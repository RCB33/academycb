-- Single rolled-back SQL transaction. Synthetic account only, no Stripe calls or email.
begin;
do $$
declare
  owner_id_qa uuid:=gen_random_uuid(); guardian_qa uuid:=gen_random_uuid();
  child_qa uuid:=gen_random_uuid(); membership_qa uuid:=gen_random_uuid(); plan_qa uuid;
  request_qa uuid; attempt_qa public.billing_request_attempts; before_digest text;
  today date:=(now() at time zone 'Europe/Madrid')::date;
  month_start date:=date_trunc('month',today);
begin
  select id into strict plan_qa from public.membership_plans order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
    values(owner_id_qa,'qa-sync-'||owner_id_qa||'@example.invalid',now(),'{"full_name":"QA rollback Stripe"}','{}');
  insert into public.profiles(id,role,full_name) values(owner_id_qa,'guardian','QA rollback Stripe')
    on conflict(id) do update set role='guardian';
  insert into public.guardians(id,user_id,full_name,phone,email)
    values(guardian_qa,owner_id_qa,'QA rollback Stripe','000000000','qa-sync-'||owner_id_qa||'@example.invalid');
  insert into public.children(id,full_name,birth_year) values(child_qa,'QA rollback Stripe',2015);
  insert into public.child_guardians(child_id,guardian_id,is_primary) values(child_qa,guardian_qa,true);
  insert into public.academy_memberships(id,child_id,plan_id,status,start_date,end_date,monthly_price,plan_snapshot,agreed_payment_method)
    values(membership_qa,child_qa,plan_qa,'active',today,month_start+interval '3 months'-interval '1 day',75,'{"frequency":"mensual","qa":true}','cash');
  insert into public.payments(child_id,ref_id,amount,type,status,concept_code,covered_month,due_date,description)
    select child_qa,membership_qa,75,'academy','pending','monthly',to_char(d,'YYYY-MM'),greatest(today,d::date),'QA rollback monthly'
    from generate_series(month_start::timestamp,month_start+interval '2 months',interval '1 month') d;
  select md5(string_agg(to_jsonb(p)::text,'' order by id)) into before_digest from public.payments p;
  execute 'set local role service_role';
  request_qa:=(public.prepare_parent_monthly_billing(owner_id_qa,guardian_qa,'live')->>'requestId')::uuid;
  if request_qa is null then raise exception 'Missing family request'; end if;
  attempt_qa:=public.reserve_billing_request(request_qa,owner_id_qa,'live',22500);
  if attempt_qa.id is null then raise exception 'Missing attempt'; end if;
  update public.billing_request_attempts set state='active',schedule_id='qa_only_'||attempt_qa.id,billing_status='scheduled' where id=attempt_qa.id;
  if (select agreed_payment_method from public.academy_memberships where id=membership_qa) is distinct from 'cash'
    then raise exception 'Premature activation'; end if;
  update public.billing_requests set state='active' where id=request_qa and state='processing';
  if not found then raise exception 'Missing activation'; end if;
  update public.billing_requests set state='active' where id=request_qa;
  if (select agreed_payment_method from public.academy_memberships where id=membership_qa) is distinct from 'stripe'
    then raise exception 'Method not synced'; end if;
  if (select count(*) from public.billing_request_attempts where request_id=request_qa)<>1 then raise exception 'Duplicate attempt'; end if;
  execute 'reset role';
  if before_digest is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p)
    then raise exception 'Receipt change'; end if;
end $$;
rollback;
select 'PASS rolled back' result, count(*) payment_count, md5(string_agg(to_jsonb(p)::text,'' order by id)) payment_digest from public.payments p;
