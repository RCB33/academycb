-- Optional, parent-initiated card authorization using existing accepted receipts.
-- Never insert/update payments or change the agreed cash method before consent.
create or replace function public.prepare_parent_monthly_choice(owner_input uuid, guardian_input uuid, mode_input text, children_input uuid[], day_input integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 g public.guardians%rowtype; m public.academy_memberships%rowtype; p public.payments%rowtype;
 ids uuid[]:='{}'; child_ids uuid[]:='{}'; child uuid; request_id uuid:=gen_random_uuid();
 -- Only billing_request_items.due_date is a collection date. The snapshot
 -- always retains the actual receipt due date for the checkout recheck.
 charge_day int:=1; upfront uuid[]:='{}'; starts_later boolean;
 first_percentage int; scheduled_from date;
 total bigint:=0; first_due date; month_count int; existing uuid;
 today date:=(now() at time zone 'Europe/Madrid')::date;
 month_start date:=date_trunc('month',now() at time zone 'Europe/Madrid')::date;
 next_month date:=(date_trunc('month',now() at time zone 'Europe/Madrid')+interval '1 month')::date;

begin
 if mode_input is null or mode_input not in ('live','test') then raise exception 'Entorno no válido';end if;
 if day_input is not null and (day_input not between 1 and 5 or coalesce(cardinality(children_input),0)<2)
 then raise exception 'Día de cargo no válido';end if;
 -- The server verifies Auth email before this service-role-only RPC; do not grant access to auth.users.
 if not exists(select 1 from public.profiles where id=owner_input and role='guardian')
 then raise exception 'Inicia sesión con tu cuenta familiar';end if;
 select * into g from public.guardians where id=guardian_input and user_id=owner_input;
 if not found then raise exception 'Cuenta familiar no disponible';end if;
 -- Serialize repeated clicks and use the same child/payment lock order as checkout.
 perform pg_advisory_xact_lock(hashtextextended(guardian_input::text,7));
 for child in select cg.child_id from public.child_guardians cg join public.children c on c.id=cg.child_id where cg.guardian_id=g.id and c.archived_at is null order by cg.child_id loop
  child_ids:=array_append(child_ids,child);
  perform pg_advisory_xact_lock(hashtextextended(child::text,2));
 end loop;
 -- A single selection is independent. A family selection must still match
 -- all the children shown, even if a different tab has since reserved one.
 if children_input is not null then
  if cardinality(children_input) not between 1 and 12 or not (children_input <@ child_ids)
     or cardinality(children_input)<>(select count(distinct x) from unnest(children_input) x)
  then raise exception 'Selección no disponible';end if;
  child_ids:=children_input;
 end if;
 perform 1 from public.payments where child_id=any(child_ids) and type='academy' order by id for update;
 for m in select * from public.academy_memberships where child_id=any(child_ids) and status in ('active','pending_payment') and end_date>=today and plan_snapshot->>'frequency'='mensual' order by id loop
  -- Match the portal: never include a sibling still awaiting history review.
  if m.history_review_required and m.history_reviewed_at is null then continue;end if;
  -- Existing family/admin links and older Stripe contracts keep their own flow.
  if exists(select 1 from public.academy_checkout_contracts where membership_id=m.id and mode=mode_input and state not in ('expired','cancelled')) then continue;end if;
  if exists(select 1 from public.billing_request_items i join public.payments receipt on receipt.id=i.payment_id join public.billing_requests r on r.id=i.request_id
    where receipt.ref_id=m.id and r.mode=mode_input and r.state<>'cancelled' and (r.expires_at>now() or r.state in ('processing','active','cancelling','completed')))
  then continue;end if;
  if exists(select 1 from public.family_billing_members f join public.enrollment_requests e on e.id=f.request_id
    where e.academy_details->'accepted'->>'membership_id'=m.id::text and e.status='enrolled' and e.academy_details->>'payment_choice'='monthly_card'
    and not exists(select 1 from public.billing_requests where id=f.batch_id and state='cancelled')) then continue;end if;
  -- Missing/current adjusted receipts need review; never invent a debt or skip it silently.
  if m.start_date<=today and not exists(select 1 from public.payments where ref_id=m.id and type='academy' and concept_code='monthly' and covered_month=to_char(month_start,'YYYY-MM') and status in ('pending','failed','paid'))
  then raise exception 'Falta revisar la cuota de este mes. Contacta con Academy';end if;
  for p in select * from public.payments where ref_id=m.id and type='academy' and concept_code='monthly' and due_date>=month_start and status in ('pending','failed') order by due_date,id loop
   -- A mid-month date is valid only for the actual first receipt. Never
   -- turn a date adjustment or an unrecognised discount into a subscription.
   starts_later:=p.due_date=m.start_date and m.start_date>today;
   first_percentage:=case when extract(day from m.start_date)<=7 then 100
     when extract(day from m.start_date)<=15 then 75
     when extract(day from m.start_date)<=22 then 50 else 25 end;
   if p.child_id is distinct from m.child_id or p.due_date<m.start_date or p.due_date>m.end_date
      or p.covered_month is distinct from to_char(p.due_date,'YYYY-MM')
      or m.monthly_price is null or p.amount is null
      or (starts_later and p.amount is distinct from round(m.monthly_price*first_percentage/100,2))
      or (not starts_later and p.due_date>=next_month and
          (extract(day from p.due_date)<>1 or p.amount is distinct from m.monthly_price))
      or (not starts_later and p.due_date<next_month and (p.amount>m.monthly_price or m.start_date>today))
      or p.amount<0.50 or p.amount*100<>trunc(p.amount*100)
      or exists(select 1 from public.manual_receipt_allocations where payment_id=p.id)
      or exists(select 1 from public.receipt_checkout_attempts where payment_id=p.id and mode=mode_input and state in ('creating','open','paid'))
   then raise exception 'Hay una cuota con un ajuste o un pago en curso. Contacta con Academy para revisarla';end if;
   if exists(select 1 from public.payments other where other.ref_id=m.id and other.id<>p.id and other.type='academy' and other.concept_code='monthly' and other.covered_month=p.covered_month and other.status<>'cancelled')
   then raise exception 'Hay recibos del mismo mes que necesitan revisión';end if;
   if starts_later and extract(day from p.due_date)>5 then
    -- First instalment after the collection window: disclose and collect
    -- this exact (possibly prorated) receipt once at checkout.
    upfront:=array_append(upfront,p.id);
   elsif starts_later then
    charge_day:=greatest(charge_day,extract(day from p.due_date)::int);
   end if;
   ids:=array_append(ids,p.id);total:=total+(p.amount*100)::bigint;
  end loop;
 end loop;
 if children_input is not null and
    (select count(distinct child_id) from public.payments where id=any(ids))<>cardinality(children_input)
 then return jsonb_build_object('status','selection_changed');end if;
 if cardinality(ids)=0 then
  select r.id into existing from public.billing_requests r where r.guardian_id=g.id and r.mode=mode_input and r.kind='subscription' and r.source='parent_monthly'
   and (r.state in ('processing','active','cancelling') or (r.state='ready' and r.expires_at>now())) order by created_at desc limit 1;
  if existing is not null then return jsonb_build_object('requestId',existing);end if;
  return jsonb_build_object('status','no_monthly_dues');
 end if;
 -- The family authorizes one schedule with one fixed day (1..5).
 -- If that day is still ahead this month, include this month in the schedule.
 -- A parent may explicitly choose an earlier day. The late-start initial
 -- fee remains payable at checkout, never folded into the same month again.
 charge_day:=coalesce(day_input,charge_day);
 scheduled_from:=case when today<month_start+charge_day-1 then month_start else next_month end;
 select count(distinct covered_month),min(date_trunc('month',due_date)::date)
 into month_count,first_due from public.payments
 where id=any(ids) and not(id=any(upfront)) and due_date>=scheduled_from;
 if month_count>10 or cardinality(ids)>180 or total not between 50 and 100000000 or exists(
  select 1 from (
   select date_trunc('month',due_date)::date as month_date,
          dense_rank() over(order by covered_month)-1 n
   from public.payments
   where id=any(ids) and not(id=any(upfront)) and due_date>=scheduled_from
  ) s where s.month_date<>(first_due+make_interval(months=>s.n::int))::date)
 then raise exception 'El calendario contiene ajustes. Contacta con Academy antes de autorizarlo';end if;
 insert into public.billing_requests(id,child_id,guardian_id,created_by,kind,mode,title,total_cents,expires_at,recipient_email,source)
 values(request_id,(select child_id from public.payments where id=ids[1]),g.id,owner_input,'subscription',mode_input,'Academia · Cuota mensual con tarjeta',total,
  least(now()+interval '7 days',(next_month::timestamp at time zone 'Europe/Madrid'),
        ((first_due+charge_day-1)::timestamp at time zone 'Europe/Madrid')),g.email,'parent_monthly');
 insert into public.billing_request_items(request_id,payment_id,position,amount_cents,due_date,snapshot,phase)
 select request_id,receipt.id,row_number() over(order by receipt.due_date,receipt.child_id,receipt.id),(receipt.amount*100)::bigint,
  case when receipt.due_date<scheduled_from or receipt.id=any(upfront) then receipt.due_date
       else date_trunc('month',receipt.due_date)::date+charge_day-1 end,
  jsonb_build_object('amount',receipt.amount,'description',receipt.description,'due_date',receipt.due_date,'child_id',receipt.child_id,'child_name',c.full_name,'ref_id',receipt.ref_id,'type',receipt.type,'covered_month',receipt.covered_month),case when receipt.due_date<scheduled_from or receipt.id=any(upfront) then 'initial' else 'recurring' end
 from public.payments receipt join public.children c on c.id=receipt.child_id where receipt.id=any(ids);
 return jsonb_build_object('requestId',request_id);
end $$;

revoke all on function public.prepare_parent_monthly_choice(uuid,uuid,text,uuid[],integer) from public,anon,authenticated;
grant execute on function public.prepare_parent_monthly_choice(uuid,uuid,text,uuid[],integer) to service_role;

-- Preserve the existing endpoint and its default calendar for older clients.
create or replace function public.prepare_parent_monthly_billing(owner_input uuid, guardian_input uuid, mode_input text)
returns jsonb language sql security invoker set search_path='' as $$
 select public.prepare_parent_monthly_choice(owner_input,guardian_input,mode_input,null,null)
$$;
revoke all on function public.prepare_parent_monthly_billing(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.prepare_parent_monthly_billing(uuid,uuid,text) to service_role;

-- Only abandon a self-service preview that never reached checkout. Reserve
-- also locks the request before changing its state. Keep every item for audit.
create or replace function public.discard_parent_monthly_preview(owner_input uuid, request_input uuid, mode_input text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.billing_requests r
 where r.id=request_input and r.source='parent_monthly' and r.kind='subscription'
 and r.mode=mode_input and r.created_by=owner_input and r.state='ready' and r.expires_at>now()
 and exists(select from public.guardians g join public.profiles u on u.id=g.user_id
            where g.id=r.guardian_id and u.id=owner_input and u.role='guardian')
 for update;
 if not found or exists(select from public.billing_request_attempts where request_id=request_input)
 then return false;end if;
 update public.billing_requests set state='cancelled' where id=request_input and state='ready';
 return found;
end $$;
revoke all on function public.discard_parent_monthly_preview(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.discard_parent_monthly_preview(uuid,uuid,text) to service_role;
