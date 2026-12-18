set local lock_timeout = '3s';

-- Match the method used by the admin player card, not payment_method (original
-- choice) or any receipt. No backfill and no calls to the payment provider.
create function private.sync_confirmed_academy_stripe_method()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  request_key uuid;
begin
  if tg_table_name = 'academy_checkout_contracts' then
    -- Older monthly contracts are attached directly to a single membership.
    update public.academy_memberships m set agreed_payment_method = 'stripe'
    where m.id = new.membership_id
      and m.status in ('active','pending_payment') and m.end_date >= (now() at time zone 'Europe/Madrid')::date
      and m.agreed_payment_method is distinct from 'stripe'
      and exists (select 1 from public.children c where c.id = m.child_id and c.archived_at is null);
    return new;
  end if;

  -- Checkout binds the schedule and then activates the request. Recheck both
  -- facts on either transition so a retry or late confirmation is safe.
  if tg_table_name = 'billing_requests' then
    request_key := new.id;
  else
    request_key := new.request_id;
  end if;
  if not exists (
    select 1 from public.billing_requests r
    join public.billing_request_attempts a on a.request_id = r.id
    where r.id = request_key and r.mode = 'live' and r.kind = 'subscription'
      and r.state = 'active' and a.state = 'active'
      and a.billing_status in ('scheduled','active')
      and (nullif(btrim(a.schedule_id),'') is not null or nullif(btrim(a.subscription_id),'') is not null)
  ) then return new; end if;

  -- A family request can span several children. Only recurring line items
  -- identify the memberships covered, never the request's primary child.
  update public.academy_memberships m set agreed_payment_method = 'stripe'
  where m.status in ('active','pending_payment') and m.end_date >= (now() at time zone 'Europe/Madrid')::date
    and m.agreed_payment_method is distinct from 'stripe'
    and exists (
      select 1 from public.billing_request_items i
      join public.payments p on p.id = i.payment_id
      join public.children c on c.id = p.child_id and c.archived_at is null
      where i.request_id = request_key and i.phase = 'recurring'
        and p.type = 'academy' and p.concept_code = 'monthly'
        and p.ref_id = m.id and p.child_id = m.child_id
        and p.status not in ('cancelled','refunded')
    );
  return new;
end $$;

revoke all on function private.sync_confirmed_academy_stripe_method() from public, anon, authenticated;

create trigger sync_stripe_method_request after update of state on public.billing_requests
for each row when (new.mode = 'live' and new.kind = 'subscription'
  and new.state = 'active' and old.state is distinct from new.state)
execute function private.sync_confirmed_academy_stripe_method();

create trigger sync_stripe_method_attempt
after update of state, billing_status, schedule_id, subscription_id on public.billing_request_attempts
for each row when (new.state = 'active' and new.billing_status in ('scheduled','active')
  and (new.schedule_id is not null or new.subscription_id is not null)
  and (old.state <> 'active' or old.billing_status not in ('scheduled','active')
    or (old.schedule_id is null and old.subscription_id is null)))
execute function private.sync_confirmed_academy_stripe_method();

create trigger sync_stripe_method_contract
after update of state, billing_status, stripe_schedule_id, stripe_subscription_id on public.academy_checkout_contracts
for each row when (new.mode = 'live' and new.choice = 'monthly'
  and new.state = 'active' and new.billing_status = 'active'
  and (nullif(btrim(new.stripe_schedule_id),'') is not null or nullif(btrim(new.stripe_subscription_id),'') is not null)
  and (old.state <> 'active' or old.billing_status <> 'active'
    or (old.stripe_schedule_id is null and old.stripe_subscription_id is null)))
execute function private.sync_confirmed_academy_stripe_method();
