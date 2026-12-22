\set ON_ERROR_STOP on
-- Disposable local PostgreSQL only. No production data; rollback all fixtures.
begin;
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.profiles(id uuid primary key,role text);
create function public.has_role(text[]) returns boolean language sql as $$select exists(select 1 from public.profiles where id=auth.uid() and role=any($1))$$;
create table public.children(id uuid primary key,full_name text,archived_at timestamptz);
create table public.guardians(id uuid primary key,user_id uuid, email text);
create table public.child_guardians(child_id uuid,guardian_id uuid);
create table public.payments(id uuid primary key,child_id uuid,amount numeric,status text,type text,ref_id uuid,description text,due_date date,covered_month text,concept_code text,method text,paid_at timestamptz,updated_at timestamptz,stripe_invoice_id text);
create table public.manual_receipt_allocations(id uuid primary key,payment_id uuid);
create table public.receipt_checkout_attempts(id uuid primary key,payment_id uuid,mode text,state text);
create table public.academy_checkout_contracts(id uuid primary key,membership_id uuid,mode text,state text);
create table public.campus_enrollments(id uuid primary key,status text);
create table public.orders(id uuid primary key,status text);
grant usage on schema public,auth,private to authenticated,service_role;
grant select on public.profiles,public.guardians,public.child_guardians to authenticated;
\ir ../supabase/migrations/20261119100055_admin_billing_requests.sql
\ir ../supabase/migrations/20261119102115_billing_request_lock_order.sql

create table public.enrollment_requests(id uuid primary key,service text,status text,email text,child_name text,accepted_child_id uuid,academy_details jsonb);
create table public.academy_memberships(id uuid primary key,child_id uuid,status text,start_date date,end_date date,monthly_price numeric,plan_snapshot jsonb,agreed_payment_method text default 'stripe');
create table private.combined_enrollment_submissions(id uuid primary key,result jsonb);
create function private.submit_combined_enrollment(uuid,uuid,text,jsonb) returns jsonb language sql as $$select '[]'::jsonb$$;
\ir ../supabase/migrations/20261120153011_academy_initial_card_payment.sql
\ir ../supabase/migrations/20261121183737_family_academy_billing.sql
alter table auth.users add column email_confirmed_at timestamptz default now();
\ir ../supabase/migrations/20261124173004_parent_monthly_self_service.sql
\ir ../supabase/migrations/20261130201700_parent_current_month_payment.sql
alter table public.academy_memberships add column history_review_required boolean default false, add column history_reviewed_at timestamptz;
\ir ../supabase/migrations/20261222100713_parent_payment_choice.sql

insert into auth.users(id) values('00000000-0000-0000-0000-000000000002');
insert into profiles values('00000000-0000-0000-0000-000000000002','guardian');
insert into children values('10000000-0000-0000-0000-000000000001','QA mensualidad',null);
insert into guardians values('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','qa@example.invalid');
insert into child_guardians values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001');
insert into academy_memberships(id,child_id,status,start_date,end_date,monthly_price,plan_snapshot,agreed_payment_method)
values('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','active',date_trunc('month',now() at time zone 'Europe/Madrid')-interval '1 month',date_trunc('month',now() at time zone 'Europe/Madrid')+interval '3 months'-interval '1 day',75,'{"frequency":"mensual"}','cash');
insert into payments(id,child_id,ref_id,amount,type,status,concept_code,covered_month,due_date,description)
select gen_random_uuid(),'10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',75,'academy','pending','monthly',to_char(d,'YYYY-MM'),d,'Cuota mensual'
from generate_series(date_trunc('month',now() at time zone 'Europe/Madrid')-interval '1 month',date_trunc('month',now() at time zone 'Europe/Madrid')+interval '2 months',interval '1 month') d;
insert into payments(id,child_id,ref_id,amount,type,status,concept_code,covered_month,due_date,description)
select gen_random_uuid(),'10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',amount,'academy','pending',concept,to_char(now() at time zone 'Europe/Madrid','YYYY-MM'),(now() at time zone 'Europe/Madrid')::date,concept from (values(30,'registration'),(50,'annual_plus')) v(amount,concept);
grant all on all tables in schema public to service_role;
set local role service_role;
do $$declare owner uuid:='00000000-0000-0000-0000-000000000002'; guardian uuid:='20000000-0000-0000-0000-000000000001'; rid uuid; original_digest text; a public.billing_request_attempts; current_start date:=date_trunc('month',now() at time zone 'Europe/Madrid'); next_start date:=(date_trunc('month',now() at time zone 'Europe/Madrid')+interval '1 month');begin
 select md5(string_agg(row_to_json(p)::text,'' order by id)) into original_digest from payments p;
 rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if rid is null or (select total_cents from billing_requests where id=rid)<>22500 then raise exception 'Wrong monthly-only total';end if;
 if (select count(*) from billing_request_items where request_id=rid and phase='initial')<>1 or (select sum(amount_cents) from billing_request_items where request_id=rid and phase='initial')<>7500 then raise exception 'Current month was not initial';end if;
 if exists(select 1 from billing_request_items i join payments p on p.id=i.payment_id where i.request_id=rid and (p.concept_code<>'monthly' or p.due_date<current_start)) then raise exception 'Extras or arrears included';end if;
 if (select min(due_date) from billing_request_items where request_id=rid and phase='recurring')<>next_start then raise exception 'Wrong next billing date';end if;
 if (select expires_at from billing_requests where id=rid)>(next_start::timestamp at time zone 'Europe/Madrid') then raise exception 'Quote crosses month boundary';end if;
 if (prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid<>rid then raise exception 'Duplicate request';end if;
 if original_digest is distinct from (select md5(string_agg(row_to_json(p)::text,'' order by id)) from payments p) then raise exception 'Receipts changed before payment';end if;
 -- A current month paid in cash after review must prevent card checkout.
 update payments set status='paid' where due_date=current_start and concept_code='monthly';
 begin perform reserve_billing_request(rid,owner,'test',22500);raise exception 'Stale paid receipt accepted';exception when others then if sqlerrm='Stale paid receipt accepted' then raise;end if;end;
 delete from billing_request_attempts where request_id=rid; delete from billing_request_items where request_id=rid; delete from billing_requests where id=rid;
 rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if exists(select 1 from billing_request_items where request_id=rid and phase='initial') then raise exception 'Paid current month charged twice';end if;
 if (select total_cents from billing_requests where id=rid)<>15000 then raise exception 'Paid current month total';end if;
 delete from billing_request_attempts where request_id=rid; delete from billing_request_items where request_id=rid; delete from billing_requests where id=rid;
 -- Preserve the authoritative prorated receipt; never charge a full month instead.
 update payments set status='pending',amount=37.50 where due_date=current_start and concept_code='monthly';
 rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if (select sum(amount_cents) from billing_request_items where request_id=rid and phase='initial')<>3750 then raise exception 'Prorated current month changed';end if;
 a:=reserve_billing_request(rid,owner,'test',18750);
 if a.expires_at>(select expires_at from billing_requests where id=rid) then raise exception 'Checkout exceeds quote';end if;
 if (prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid<>rid then raise exception 'Open checkout duplicated';end if;
 delete from billing_request_attempts where request_id=rid; delete from billing_request_items where request_id=rid; delete from billing_requests where id=rid;
 -- Partial manual collections, missing current receipts and concurrent single payments need review.
 insert into manual_receipt_allocations values(gen_random_uuid(),(select id from payments where due_date=current_start and concept_code='monthly'));
 begin perform prepare_parent_monthly_billing(owner,guardian,'test');raise exception 'Partial receipt accepted';exception when others then if sqlerrm='Partial receipt accepted' then raise;end if;end;
 delete from manual_receipt_allocations;
 insert into receipt_checkout_attempts values(gen_random_uuid(),(select id from payments where due_date=current_start and concept_code='monthly'),'test','open');
 begin perform prepare_parent_monthly_billing(owner,guardian,'test');raise exception 'Open single checkout accepted';exception when others then if sqlerrm='Open single checkout accepted' then raise;end if;end;
 delete from receipt_checkout_attempts;
 update payments set status='cancelled' where due_date=current_start and concept_code='monthly';
 begin perform prepare_parent_monthly_billing(owner,guardian,'test');raise exception 'Missing current month skipped';exception when others then if sqlerrm='Missing current month skipped' then raise;end if;end;
 update payments set status='pending' where due_date=current_start and concept_code='monthly';
 -- Last month: current fee only, including the final day of the membership.
 delete from payments where due_date>=next_start;
 update academy_memberships set end_date=(now() at time zone 'Europe/Madrid')::date;
 rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if (select count(*) from billing_request_items where request_id=rid)<>1 or exists(select 1 from billing_request_items where request_id=rid and phase='recurring') then raise exception 'Final month selection';end if;
 -- Existing admin requests cannot be returned as if they were monthly-only links.
 update billing_requests set source='admin' where id=rid;
 if prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId' is not null then raise exception 'Admin request reused';end if;
 if exists(select 1 from academy_memberships where agreed_payment_method<>'cash') then raise exception 'Cash changed without consent';end if;
end $$;
reset role;
rollback;
select 'PASS current month initial, future schedule, paid and partial receipts, extras/arrears excluded, idempotency, expiry, last month and existing links' as result;
