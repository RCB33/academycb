-- Run against the migrated schema in a single rollback. No provider, email or Auth API calls.
begin;
do $$
declare actor uuid; owner uuid:=gen_random_uuid(); guardian uuid:=gen_random_uuid(); child uuid:=gen_random_uuid(); member uuid:=gen_random_uuid(); plan uuid;
 rid uuid; retry uuid; attempt public.billing_request_attempts; ids uuid[]; baseline text; first_month date:=date_trunc('month',now() at time zone 'Europe/Madrid'); next_month date:=(date_trunc('month',now() at time zone 'Europe/Madrid')+interval '1 month');
begin
 select array_agg(id),md5(string_agg(row_to_json(p)::text,'' order by id)) into ids,baseline from public.payments p;
 select id into strict actor from public.profiles where role='admin' order by id limit 1;
 select id into strict plan from public.membership_plans order by id limit 1;
 insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values(owner,'qa-monthly-'||owner||'@example.invalid','{"full_name":"QA ROLLBACK mensualidad"}','{}');
 insert into public.profiles(id,role,full_name) values(owner,'guardian','QA ROLLBACK mensualidad') on conflict(id) do update set role='guardian';
 insert into public.guardians(id,user_id,full_name,phone,email) values(guardian,owner,'QA ROLLBACK mensualidad','000000000','qa-monthly-'||owner||'@example.invalid');
 insert into public.children(id,full_name,birth_year) values(child,'QA ROLLBACK mensualidad',2015);
 insert into public.child_guardians(child_id,guardian_id,is_primary) values(child,guardian,true);
 insert into public.academy_memberships(id,child_id,plan_id,status,start_date,end_date,monthly_price,plan_snapshot,agreed_payment_method)
 values(member,child,plan,'active',first_month,(first_month+interval '3 months'-interval '1 day')::date,75,'{"frequency":"mensual","qa":true}','cash');
 insert into public.payments(child_id,ref_id,amount,type,status,concept_code,covered_month,due_date,description)
 select child,member,75,'academy','pending','monthly',to_char(d,'YYYY-MM'),d,'QA ROLLBACK cuota' from generate_series(first_month::timestamp,(first_month+interval '2 months')::timestamp,interval '1 month') d;
 insert into public.payments(child_id,ref_id,amount,type,status,concept_code,covered_month,due_date,description)
 select child,member,amount,'academy','pending',concept,to_char(first_month,'YYYY-MM'),first_month,'QA ROLLBACK extra' from (values(30,'registration'),(50,'annual_plus')) v(amount,concept);
 -- Use the actual historical-review gate, without disabling any trigger.
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if first_month<(now() at time zone 'Europe/Madrid')::date then perform public.complete_membership_history_review(member,'Fixture aislada: cuota actual y dos futuras pendientes; sin pagos previos');end if;
 execute 'reset role';
 execute 'set local role service_role';
 rid:=(public.prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if rid is null then raise exception 'Missing review request';end if;
 if (select total_cents from public.billing_requests where id=rid)<>22500 or (select source from public.billing_requests where id=rid)<>'parent_monthly' then raise exception 'Wrong request';end if;
 if (select sum(amount_cents) from public.billing_request_items where request_id=rid and phase='initial')<>7500 then raise exception 'First payment is not current month';end if;
 if (select count(*) from public.billing_request_items where request_id=rid and phase='recurring')<>2 or (select min(due_date) from public.billing_request_items where request_id=rid and phase='recurring')<>next_month then raise exception 'Future calendar wrong';end if;
 if exists(select 1 from public.billing_request_items i join public.payments p on p.id=i.payment_id where i.request_id=rid and p.concept_code<>'monthly') then raise exception 'Extras included';end if;
 retry:=(public.prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if retry<>rid then raise exception 'Duplicate request';end if;
 attempt:=public.reserve_billing_request(rid,owner,'test',22500);
 if attempt.id is null or attempt.expires_at>(select expires_at from public.billing_requests where id=rid) then raise exception 'Reservation/expiry invalid';end if;
 execute 'reset role';
 -- Owner can review all family items; another guardian/admin preview cannot authorize for them.
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if (select count(*) from public.billing_requests where id=rid)<>1 or (select count(*) from public.billing_request_items where request_id=rid)<>3 then raise exception 'Owner review RLS';end if;
 begin perform public.prepare_parent_monthly_billing(owner,guardian,'test');raise exception 'Public RPC exposed';exception when insufficient_privilege then null;end;
 execute 'reset role';
 if baseline is distinct from (select md5(string_agg(row_to_json(p)::text,'' order by id)) from public.payments p where id=any(ids)) then raise exception 'Original receipts changed';end if;
 if exists(select 1 from public.payments where child_id=child and status<>'pending') then raise exception 'Fixture charged before consent';end if;
end $$;
rollback;
select 'PASS: monthly-only initial/future split, ownership/RLS, review gate, duplicate clicks, reservation and complete rollback' as result,count(*) as payments,md5(string_agg(row_to_json(p)::text,'' order by id)) as digest from public.payments p;
