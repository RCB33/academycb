-- A guest can pay only an order for which the application issued a secret link.
create table public.store_payment_links (
  order_id uuid primary key references public.orders(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  confirmation_started_at timestamptz,
  confirmation_provider_id text
);
alter table public.store_payment_links enable row level security;
revoke all on public.store_payment_links from public,anon,authenticated;
grant select,insert,update on public.store_payment_links to service_role;

alter table public.receipt_checkout_attempts add column shop_order_id uuid references public.orders(id);
alter table public.receipt_checkout_attempts alter column owner_id drop not null;
alter table public.receipt_checkout_attempts add constraint receipt_owner_or_shop
  check (owner_id is not null or shop_order_id is not null);
create index receipt_checkout_shop_order on public.receipt_checkout_attempts(shop_order_id) where shop_order_id is not null;

-- Both entry points use the same receipt locks and unique active-attempt index.
-- Issuing the email link alone does not freeze a receipt for manual collection.
create function public.prepare_store_checkout(order_input uuid, token_input uuid, mode_input text, origin_input text, reserve_input boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare o public.orders%rowtype; p public.payments%rowtype; a public.receipt_checkout_attempts%rowtype; link uuid;
begin
  if mode_input is null or mode_input not in ('live','test') or origin_input is null or origin_input !~ '^https://[a-z0-9.-]+$' then raise exception 'Invalid environment'; end if;
  select * into strict o from public.orders where id=order_input for update;
  if reserve_input and not exists(select 1 from public.store_payment_links where order_id=o.id and token=token_input) then raise exception 'Invalid link'; end if;
  select * into strict p from public.payments where type='shop' and ref_id=o.id for update;
  if p.status not in ('pending','failed') or o.status not in ('pending','shipped','completed')
    or p.amount is distinct from o.total_amount or p.amount<0.50 or p.amount*100<>trunc(p.amount*100)
    or p.stripe_payment_intent_id is not null or p.stripe_invoice_id is not null
    or exists(select 1 from public.manual_receipt_allocations where payment_id=p.id)
    or exists(select 1 from public.billing_request_items i join public.billing_requests b on b.id=i.request_id where i.payment_id=p.id and b.state not in ('expired','cancelled'))
    or (select sum(quantity*price) from public.order_items where order_id=o.id) is distinct from p.amount
    then raise exception 'Order not payable'; end if;
  select * into a from public.receipt_checkout_attempts where payment_id=p.id and mode=mode_input and state in ('creating','open','paid') for update;
  if found and (a.shop_order_id is distinct from o.id or a.state='paid') then raise exception 'Order already in checkout'; end if;
  insert into public.store_payment_links(order_id) values(o.id) on conflict(order_id) do nothing;
  select token into strict link from public.store_payment_links where order_id=o.id;
  if reserve_input and a.id is null then
    insert into public.receipt_checkout_attempts(shop_order_id,payment_id,mode,amount_cents,description,return_origin,expires_at)
      values(o.id,p.id,mode_input,(p.amount*100)::bigint,'Pedido '||upper(left(o.id::text,8)),origin_input,now()+interval '24 hours') returning * into a;
  end if;
  return jsonb_build_object('token',link,'attempt',case when reserve_input then to_jsonb(a) else null end);
end $$;
revoke all on function public.prepare_store_checkout(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.prepare_store_checkout(uuid,uuid,text,text,boolean) to service_role;

-- Paying an already delivered order preserves its delivery state.
create or replace function public.sync_payment_to_commercial_source()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 or new.ref_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  if new.type = 'academy' then
    update public.academy_memberships am
    set payment_status = case
      when not exists (
        select 1 from public.payments p where p.type='academy' and p.ref_id=am.id and p.status <> 'paid'
      ) then 'paid'
      when exists (
        select 1 from public.payments p where p.type='academy' and p.ref_id=am.id
          and p.status='pending' and p.due_date < current_date
      ) then 'overdue'
      else 'pending'
    end
    where am.id = new.ref_id;
  elsif new.type = 'campus' then
    update public.campus_enrollments set status = case
      when new.status = 'paid' then 'confirmed'
      when new.status in ('cancelled','refunded') then 'cancelled'
      else 'pending_payment'
    end where id = new.ref_id;
  elsif new.type = 'tournament' then
    update public.tournament_teams set status = case
      when new.status = 'paid' then 'confirmed'
      when new.status in ('cancelled','refunded') then 'cancelled'
      else 'registered'
    end where id = new.ref_id;
  elsif new.type = 'shop' then
    update public.orders set status = case
      when new.status='paid' and status in ('shipped','completed') then status
      when new.status = 'paid' then 'paid'
      when new.status in ('cancelled','refunded') then 'cancelled'
      else 'pending'
    end where id = new.ref_id;
  end if;

  return new;
end;
$$;


create function public.confirm_store_checkout(event_input text,type_input text,attempt_input uuid,session_input text,livemode_input boolean,
  amount_input bigint,currency_input text,payment_status_input text,intent_input text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare a public.receipt_checkout_attempts%rowtype; o uuid;
begin
  select shop_order_id into strict o from public.receipt_checkout_attempts where id=attempt_input and shop_order_id is not null;
  perform 1 from public.orders where id=o for update;
  perform 1 from public.payments p join public.receipt_checkout_attempts a0 on p.id=a0.payment_id where a0.id=attempt_input and p.type='shop' and p.ref_id=o for update of p;
  if not found then raise exception 'Missing store receipt';end if;
  select * into strict a from public.receipt_checkout_attempts where id=attempt_input for update;
  -- Signed Stripe event may arrive before the Checkout API response is persisted.
  if a.stripe_session_id is null then
    update public.receipt_checkout_attempts set stripe_session_id=session_input where id=a.id;
  end if;
  perform public.confirm_receipt_checkout(event_input,type_input,attempt_input,session_input,livemode_input,amount_input,currency_input,payment_status_input,intent_input);
  if livemode_input and payment_status_input='paid' and type_input in ('checkout.session.completed','checkout.session.async_payment_succeeded') then
    update public.orders set payment_method='stripe' where id=o and payment_method is distinct from 'stripe';
    return o;
  end if;
  return null;
end $$;
revoke all on function public.confirm_store_checkout(text,text,uuid,text,boolean,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.confirm_store_checkout(text,text,uuid,text,boolean,bigint,text,text,text) to service_role;
