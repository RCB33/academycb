-- Included only by the disposable parent self-service test after a successful reservation.
alter table public.academy_checkout_contracts
  add column choice text, add column billing_status text,
  add column stripe_schedule_id text, add column stripe_subscription_id text;
\ir ../supabase/migrations/20261218194807_sync_confirmed_academy_stripe_method.sql

set local role service_role;
do $$
declare
  rid uuid := (select request_id from test_ids);
  first_plan uuid := '50000000-0000-0000-0000-000000000001';
  second_plan uuid := '50000000-0000-0000-0000-000000000002';
  other_plan uuid := gen_random_uuid();
  before_payments text;
  changed_version tid;
begin
  select md5(string_agg(to_jsonb(p)::text,'' order by id)) into before_payments from public.payments p;
  insert into public.academy_memberships(id,child_id,status,end_date,agreed_payment_method)
    select other_plan,child_id,status,end_date,'cash' from public.academy_memberships where id=first_plan;

  -- Test mode can reach active without changing a real preference.
  update public.billing_request_attempts set state='active',billing_status='scheduled',schedule_id='sched_fake' where request_id=rid;
  update public.billing_requests set state='active' where id=rid;
  if exists(select from public.academy_memberships where agreed_payment_method<>'cash') then raise exception 'test mode'; end if;

  -- A single charge, missing identifiers and an unsuccessful attempt must all be ignored.
  update public.billing_requests set mode='live',kind='payment',state='processing' where id=rid;
  update public.billing_requests set state='active' where id=rid;
  update public.billing_requests set kind='subscription',state='processing' where id=rid;
  update public.billing_request_attempts set schedule_id=null where request_id=rid;
  update public.billing_requests set state='active' where id=rid;
  update public.billing_request_attempts set billing_status='attention',schedule_id='sched_fake' where request_id=rid;
  update public.billing_requests set state='processing' where id=rid;
  update public.billing_request_attempts set billing_status='scheduled' where request_id=rid;
  if exists(select from public.academy_memberships where agreed_payment_method<>'cash') then raise exception 'premature change'; end if;

  update public.billing_requests set state='cancelled' where id=rid;
  update public.billing_request_attempts set billing_status='attention' where request_id=rid;
  update public.billing_request_attempts set billing_status='scheduled' where request_id=rid;
  if exists(select from public.academy_memberships where agreed_payment_method<>'cash') then raise exception 'cancelled request'; end if;
  update public.billing_requests set state='processing' where id=rid;

  -- The second sibling only has an initial charge. Neither it nor a separate plan is covered.
  update public.billing_request_items i set phase='initial' from public.payments p
    where i.request_id=rid and i.payment_id=p.id and p.ref_id=second_plan;
  update public.billing_requests set state='active' where id=rid;
  if (select array_agg(id) from public.academy_memberships where agreed_payment_method='stripe')
    is distinct from array[first_plan] then raise exception 'wrong membership'; end if;
  select ctid into changed_version from public.academy_memberships where id=first_plan;
  update public.billing_requests set state='active' where id=rid;
  update public.billing_request_attempts set billing_status='active',subscription_id='sub_fake' where request_id=rid;
  if (select ctid from public.academy_memberships where id=first_plan) <> changed_version then raise exception 'replayed update'; end if;

  -- Reverse event order with two eligible siblings.
  update public.billing_request_items set phase='recurring' where request_id=rid;
  update public.billing_request_attempts set state='open',billing_status='pending',schedule_id=null,subscription_id=null where request_id=rid;
  update public.billing_request_attempts set state='active',billing_status='scheduled',schedule_id='sched_late' where request_id=rid;
  if (select count(*) from public.academy_memberships where id in (first_plan,second_plan) and agreed_payment_method='stripe')<>2
    or (select agreed_payment_method from public.academy_memberships where id=other_plan)<>'cash' then raise exception 'family coverage'; end if;
  if (select ctid from public.academy_memberships where id=first_plan) <> changed_version then raise exception 'redundant update'; end if;

  insert into public.academy_checkout_contracts(id,membership_id,mode,choice,state,billing_status)
    values(gen_random_uuid(),other_plan,'live','monthly','open','pending');
  update public.academy_checkout_contracts set state='active',stripe_subscription_id='sub_legacy' where membership_id=other_plan;
  if (select agreed_payment_method from public.academy_memberships where id=other_plan)<>'cash' then raise exception 'pending contract'; end if;
  update public.academy_checkout_contracts set billing_status='active' where membership_id=other_plan;
  if (select agreed_payment_method from public.academy_memberships where id=other_plan)<>'stripe' then raise exception 'legacy contract'; end if;

  if before_payments is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p)
    or (select count(*) from public.billing_request_attempts)<>1 or (select count(*) from public.billing_requests)<>1
    or exists(select from public.billing_request_collections) then raise exception 'billing side effect'; end if;
end $$;
reset role;
select 'PASS confirmed Stripe method, siblings, retries, one-off, failed, test and legacy, no new billing' as result;
