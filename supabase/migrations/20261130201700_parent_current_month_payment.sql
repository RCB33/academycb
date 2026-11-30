-- Parent self-service charges only accepted monthly receipts: current month now, later months automatically.
-- No payment records or existing Stripe authorizations are changed by this migration.
alter table public.billing_requests add column source text not null default 'admin' check(source in ('admin','parent_monthly'));

-- Optional, parent-initiated card authorization using existing accepted receipts.
-- Never insert/update payments or change the agreed cash method before consent.
create or replace function public.prepare_parent_monthly_billing(owner_input uuid, guardian_input uuid, mode_input text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 g public.guardians%rowtype; m public.academy_memberships%rowtype; p public.payments%rowtype;
 ids uuid[]:='{}'; child_ids uuid[]:='{}'; child uuid; request_id uuid:=gen_random_uuid();
 total bigint:=0; first_due date; month_count int; existing uuid;
 today date:=(now() at time zone 'Europe/Madrid')::date;
 month_start date:=date_trunc('month',now() at time zone 'Europe/Madrid')::date;
 next_month date:=(date_trunc('month',now() at time zone 'Europe/Madrid')+interval '1 month')::date;

begin
 if mode_input is null or mode_input not in ('live','test') then raise exception 'Entorno no válido';end if;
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
 perform 1 from public.payments where child_id=any(child_ids) and type='academy' order by id for update;
 for m in select * from public.academy_memberships where child_id=any(child_ids) and status in ('active','pending_payment') and end_date>=today and plan_snapshot->>'frequency'='mensual' order by id loop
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
   if p.child_id is distinct from m.child_id or p.due_date<m.start_date or p.due_date>m.end_date or (p.due_date>=next_month and extract(day from p.due_date)<>1)
      or p.covered_month is distinct from to_char(p.due_date,'YYYY-MM') or (p.due_date>=next_month and p.amount is distinct from m.monthly_price) or (p.due_date<next_month and (p.amount is null or p.amount>m.monthly_price or m.start_date>today))
      or p.amount<0.50 or p.amount*100<>trunc(p.amount*100)
      or exists(select 1 from public.manual_receipt_allocations where payment_id=p.id)
      or exists(select 1 from public.receipt_checkout_attempts where payment_id=p.id and mode=mode_input and state in ('creating','open','paid'))
   then raise exception 'Hay una cuota con un ajuste o un pago en curso. Contacta con Academy para revisarla';end if;
   if exists(select 1 from public.payments other where other.ref_id=m.id and other.id<>p.id and other.type='academy' and other.concept_code='monthly' and other.covered_month=p.covered_month and other.status<>'cancelled')
   then raise exception 'Hay recibos del mismo mes que necesitan revisión';end if;
   ids:=array_append(ids,p.id);total:=total+(p.amount*100)::bigint;
  end loop;
 end loop;
 if cardinality(ids)=0 then
  select r.id into existing from public.billing_requests r where r.guardian_id=g.id and r.mode=mode_input and r.kind='subscription' and r.source='parent_monthly'
   and (r.state in ('processing','active','cancelling') or (r.state='ready' and r.expires_at>now())) order by created_at desc limit 1;
  if existing is not null then return jsonb_build_object('requestId',existing);end if;
  return jsonb_build_object('status','no_monthly_dues');
 end if;
 -- Stripe schedules run consecutive months. Never shift a gap or paid month.
 select count(distinct due_date),min(due_date) into month_count,first_due from public.payments where id=any(ids) and due_date>=next_month;
 if month_count>10 or cardinality(ids)>180 or total not between 50 and 100000000 or exists(
  select 1 from (select due_date,row_number() over(order by due_date)-1 n from public.payments where id=any(ids) and due_date>=next_month group by due_date) s
  where s.due_date<>(first_due+make_interval(months=>s.n::int))::date)
 then raise exception 'El calendario contiene ajustes. Contacta con Academy antes de autorizarlo';end if;
 insert into public.billing_requests(id,child_id,guardian_id,created_by,kind,mode,title,total_cents,expires_at,recipient_email,source)
 values(request_id,(select child_id from public.payments where id=ids[1]),g.id,owner_input,'subscription',mode_input,'Academia · Cuota mensual con tarjeta',total,
  least(now()+interval '7 days',(next_month::timestamp at time zone 'Europe/Madrid')),g.email,'parent_monthly');
 insert into public.billing_request_items(request_id,payment_id,position,amount_cents,due_date,snapshot,phase)
 select request_id,receipt.id,row_number() over(order by receipt.due_date,receipt.child_id,receipt.id),(receipt.amount*100)::bigint,receipt.due_date,
  jsonb_build_object('amount',receipt.amount,'description',receipt.description,'due_date',receipt.due_date,'child_id',receipt.child_id,'child_name',c.full_name,'ref_id',receipt.ref_id,'type',receipt.type,'covered_month',receipt.covered_month),case when receipt.due_date<next_month then 'initial' else 'recurring' end
 from public.payments receipt join public.children c on c.id=receipt.child_id where receipt.id=any(ids);
 return jsonb_build_object('requestId',request_id);
end $$;
revoke all on function public.prepare_parent_monthly_billing(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.prepare_parent_monthly_billing(uuid,uuid,text) to service_role;


-- Keep Checkout within the quoted month; Stripe requires at least 30 minutes.
create or replace function public.reserve_billing_request(request_input uuid,owner_input uuid,mode_input text,total_input bigint)
returns public.billing_request_attempts language plpgsql security invoker set search_path='' as $$
declare r public.billing_requests%rowtype; a public.billing_request_attempts%rowtype; p public.payments%rowtype; i public.billing_request_items%rowtype;
begin
 perform 1 from public.payments where id in(select payment_id from public.billing_request_items where request_id=request_input) order by id for update;
 select * into strict r from public.billing_requests where id=request_input for update;
 if r.mode is distinct from mode_input or r.total_cents is distinct from total_input or r.state in ('cancelled','cancelling') then raise exception 'Condiciones no válidas'; end if;
 if not exists(select 1 from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id where g.id=r.guardian_id and g.user_id=owner_input and cg.child_id=r.child_id) then raise exception 'Solicitud de otro tutor'; end if;
 if exists(select 1 from public.billing_request_items bi where bi.request_id=r.id and not exists(select 1 from public.child_guardians cg where cg.guardian_id=r.guardian_id and cg.child_id=(bi.snapshot->>'child_id')::uuid)) then raise exception 'Revisa los vínculos familiares';end if;
 if exists(select 1 from public.family_billing_members f join public.enrollment_requests er on er.id=f.request_id join public.academy_memberships am on am.id=(er.academy_details->'accepted'->>'membership_id')::uuid where f.batch_id=r.id and er.status='enrolled' and er.academy_details->>'payment_choice'='monthly_card' and am.agreed_payment_method is distinct from 'stripe') then raise exception 'Ha cambiado la forma de pago de un jugador; revisa el enlace familiar';end if;
 select * into a from public.billing_request_attempts where request_id=r.id and state not in ('expired','cancelled') for update;
 if found then
  if a.state='creating' and a.session_id is null and a.expires_at<=now() then
   update public.billing_request_attempts set state='expired' where id=a.id;
   update public.billing_requests set state='ready' where id=r.id; r.state:='ready';
  else return a; end if;
 end if;
 if r.source='parent_monthly' and r.expires_at<=now()+interval '31 minutes' then raise exception 'El mes está cambiando. Vuelve a Pagos al comenzar el nuevo mes para revisar la cuota';end if;
 if r.expires_at<=now() or r.state<>'ready' then raise exception 'Solicitud caducada o cerrada'; end if;
 for i in select * from public.billing_request_items where request_id=r.id order by payment_id loop
  select * into strict p from public.payments where id=i.payment_id;
  if p.status not in ('pending','failed') or (i.snapshot - 'child_name') is distinct from jsonb_build_object('amount',p.amount,'description',p.description,'due_date',p.due_date,'child_id',p.child_id,'ref_id',p.ref_id,'type',p.type,'covered_month',p.covered_month) or exists(select 1 from public.manual_receipt_allocations where payment_id=p.id) then raise exception 'El recibo ha cambiado; solicita un enlace nuevo'; end if;
  if exists(select 1 from public.receipt_checkout_attempts where payment_id=p.id and mode=r.mode and state in ('creating','open','paid')) or exists(select 1 from public.academy_checkout_contracts where membership_id=p.ref_id and mode=r.mode and state not in ('expired','cancelled')) then raise exception 'Hay otro pago en curso'; end if;
  if exists(select 1 from public.billing_request_items bi join public.billing_request_attempts ba on ba.request_id=bi.request_id join public.billing_requests br on br.id=bi.request_id where bi.payment_id=p.id and br.mode=r.mode and ba.state not in ('expired','cancelled')) then raise exception 'Recibo reservado por otra solicitud'; end if;
 end loop;
 insert into public.billing_request_attempts(request_id,owner_id,expires_at,terms) values(r.id,owner_input,case when r.source='parent_monthly' then least(now()+interval '1 hour',r.expires_at) else now()+interval '1 hour' end,jsonb_build_object('kind',r.kind,'title',r.title,'total_cents',r.total_cents,'items',(select jsonb_agg(jsonb_build_object('amount_cents',amount_cents,'due_date',due_date) order by position) from public.billing_request_items where request_id=r.id))) returning * into a;
 update public.billing_requests set state='processing' where id=r.id;
 return a;
end $$;

