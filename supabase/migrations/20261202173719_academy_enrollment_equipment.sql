-- Equipment is an optional historical snapshot, mandatory only for new public Academy submissions.
-- No existing requests, memberships, payments, stock or Stripe settings are changed.
-- Preserve the deployed permission checks and function ACLs via CREATE OR REPLACE.

CREATE OR REPLACE FUNCTION public.accept_academy_request(request_uuid uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; d jsonb; g jsonb; t public.teams%rowtype;
 identity jsonb; child uuid; tutor uuid; members integer; membership uuid; starts date; ends date; month_date date;
 price numeric; percentage integer; v_amount numeric; fee numeric; plus numeric; kit numeric:=0; plan uuid;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Solo administración puede aceptar plazas'; end if;
 select * into strict r from public.enrollment_requests where id=request_uuid for update;
 if r.service<>'academy' or r.academy_details is null then raise exception 'Esta solicitud requiere revisión manual del plan'; end if;
 if r.status='enrolled' and r.accepted_child_id is not null then return r.accepted_child_id; end if;
 if r.status not in ('new','contacted','interested') then raise exception 'Solicitud cerrada o ya tramitada'; end if;
 d:=r.academy_details;
 if d ? 'equipment' then
  kit:=(d->'equipment'->>'price')::numeric;
  if jsonb_typeof(d->'equipment') is distinct from 'object' or d->'equipment'->'acknowledged' is distinct from 'true'::jsonb
   or nullif(d->'equipment'->>'product_id','') is null or length(coalesce(d->'equipment'->>'name','')) not between 1 and 120
   or jsonb_typeof(d->'equipment'->'owns') is distinct from 'boolean'
   or kit is null or kit<0 or kit>10000 or kit<>round(kit,2)
   or (d->'quote'->>'equipment')::numeric is distinct from kit then raise exception 'Revisa la equipación obligatoria, su talla y su importe';end if;
  if (d->'equipment'->>'owns')::boolean then
   if kit<>0 then raise exception 'No cobres otra equipación a quien ya la tiene';end if;
  elsif kit<=0 or length(coalesce(d->'equipment'->>'size','')) not between 1 and 80
   or coalesce(d->'equipment'->>'foot_size','') !~ '^[0-9]{2}(\.5)?$'
   or (d->'equipment'->>'foot_size')::numeric not between 20 and 50 then raise exception 'Revisa la talla y el número de pie para los calcetines';end if;
  if d->'admin_review'->'equipment_reviewed' is distinct from 'true'::jsonb then raise exception 'Confirma la revisión de la equipación antes de aceptar';end if;
 elsif coalesce((d->'quote'->>'equipment')::numeric,0)<>0 then raise exception 'Falta el detalle de la equipación';end if;
 starts:=(d->>'start_date')::date;ends:=(d->'plan'->>'season_end')::date;
 price:=(d->'plan'->>'price')::numeric;plan:=(d->'plan'->>'id')::uuid;
 if starts>ends or starts<(d->'plan'->>'season_start')::date or price<=0 or price>10000 or ends<current_date then raise exception 'Temporada o tarifa no válida'; end if;
 percentage:=case when extract(day from starts)<=7 then 100 when extract(day from starts)<=15 then 75 when extract(day from starts)<=22 then 50 else 25 end;
 if (d->'quote'->>'percent')::integer is distinct from percentage or (d->'quote'->>'first_month')::numeric is distinct from round(price*percentage/100,2) then raise exception 'Revisa el cálculo de la primera cuota'; end if;
 perform pg_advisory_xact_lock(hashtextextended(lower(btrim(r.email)),46));
 identity:=public.enrollment_identity_context(request_uuid);
 tutor:=(identity->>'guardian_id')::uuid;child:=(identity->>'child_id')::uuid;
 if tutor is null then
  insert into public.guardians(full_name,email,phone) values(r.guardian_name,lower(btrim(r.email)),r.phone) returning id into tutor;
 end if;
 if child is null then
  insert into public.children(full_name,birth_date,birth_year) values(r.child_name,r.birth_date,extract(year from r.birth_date)::int) returning id into child;
  insert into public.child_guardians(child_id,guardian_id,relationship,is_primary) values(child,tutor,'Tutor',true);
 end if;
 perform 1 from public.children where id=child and archived_at is null for update;
 if not found then raise exception 'Jugador archivado o no disponible'; end if;
 if exists(select 1 from public.academy_memberships where child_id=child and status in ('active','paused','pending_payment') and start_date<=ends and end_date>=starts) then raise exception 'El jugador ya tiene un plan en este periodo. Revisa su ficha'; end if;
 if exists(select 1 from public.payments where child_id=child and type='academy' and status in ('paid','pending','failed') and amount>0 and (concept_code is null or concept_code='monthly') and (covered_month is null or covered_month between to_char(starts,'YYYY-MM') and to_char(ends,'YYYY-MM'))) then raise exception 'Hay cuotas anteriores que deben revisarse. No se ha modificado ningún pago'; end if;
 for g in select value from jsonb_array_elements(d->'groups') loop
  select * into t from public.teams where id=(g->>'id')::uuid for update;
  if not found or t.status<>'active' then raise exception 'Uno de los grupos ya no está disponible'; end if;
  if t.schedule is distinct from g->>'schedule' or t.public_offer->>'day' is distinct from g->'public_offer'->>'day' then raise exception 'El horario ha cambiado desde la solicitud. Acuerda el nuevo horario con la familia antes de tramitar la plaza'; end if;
  if t.max_players is not null and (select count(distinct c.id) from public.children c where c.archived_at is null and c.id<>child and (c.team_id=t.id or exists(select 1 from public.academy_group_assignments ga join public.academy_memberships am on am.id=ga.membership_id where ga.child_id=c.id and ga.team_id=t.id and am.status in ('active','pending_payment') and am.end_date>=starts)))>=t.max_players then raise exception 'Grupo completo. Revisa la disponibilidad'; end if;
 end loop;
 fee:=(d->'quote'->>'enrollment_fee')::numeric;
 if exists(select 1 from public.academy_memberships where child_id=child) or exists(select 1 from public.payments where child_id=child and concept_code='registration' and status not in ('cancelled','refunded')) then fee:=0; end if;
 plus:=(d->'quote'->>'plus')::numeric;
 if plus not in (0,50) then raise exception 'Plus no válido'; end if;
 if plus=50 and exists(select 1 from public.payments where child_id=child and concept_code='plus' and status not in ('cancelled','refunded') and (due_date is null or due_date between (d->'plan'->>'season_start')::date and ends)) then plus:=0; end if;
 insert into public.academy_memberships(child_id,plan_id,start_date,end_date,status,payment_status,payment_method,monthly_price,assignment_request_id,agreed_payment_method,plan_snapshot)
 values(child,plan,starts,ends,'active','pending',case when d->>'payment_choice'='cash' then 'cash' when d->>'payment_choice'='monthly_card' then 'stripe' else 'transferencia' end,price,r.id,case when d->>'payment_choice'='cash' then 'cash' when d->>'payment_choice'='monthly_card' then 'stripe' else null end,
  jsonb_build_object('name',d->'plan'->>'name','frequency','mensual','period_price',price,'enrollment_fee',fee,'plus',plus,'equipment',kit,'due_day',1,'season_start',d->'plan'->>'season_start','season_end',ends,'offering',d,'assigned_by',auth.uid())) returning id into membership;
 insert into public.academy_group_assignments(membership_id,team_id,child_id) select membership,(x->>'id')::uuid,child from jsonb_array_elements(d->'groups') x;
 month_date:=date_trunc('month',starts)::date;
 while month_date<=ends loop
  v_amount:=case when month_date=date_trunc('month',starts)::date then round(price*percentage/100,2) else price end;
  insert into public.payments(type,ref_id,child_id,amount,gross_amount,discount_amount,promotion_label,status,method,due_date,concept_code,covered_month,description)
  values('academy',membership,child,v_amount,price,price-v_amount,case when v_amount<price then 'Cuota de incorporación · '||percentage||' %' end,'pending',null,case when month_date=date_trunc('month',starts)::date then greatest(starts,current_date) else month_date end,'monthly',to_char(month_date,'YYYY-MM'),(d->'plan'->>'name')||' · '||to_char(month_date,'YYYY-MM'));
  month_date:=(month_date+interval '1 month')::date;
 end loop;
 if fee>0 then insert into public.payments(type,ref_id,child_id,amount,status,method,due_date,concept_code,description) values('academy',membership,child,fee,'pending',null,greatest(starts,current_date),'registration','Matrícula · nuevo jugador'); end if;
 if plus>0 then insert into public.payments(type,ref_id,child_id,amount,status,method,due_date,concept_code,description) values('academy',membership,child,plus,'pending',null,greatest(starts,current_date),'plus','Plan Plus · pago anual único'); end if;
 if kit>0 then
  insert into public.payments(type,ref_id,child_id,amount,status,method,due_date,concept_code,description)
  values('academy',membership,child,kit,'pending',null,greatest(starts,current_date),'kit',(d->'equipment'->>'name')||' · Talla '||(d->'equipment'->>'size')||' · Pie EU '||(d->'equipment'->>'foot_size')||' · pago único');
 end if;
 update public.children set team_id=(d->'groups'->0->>'id')::uuid,category_id=(select category_id from public.teams where id=(d->'groups'->0->>'id')::uuid) where id=child;
 update public.enrollment_requests set status='enrolled',accepted_child_id=child,last_contact_at=now(),academy_details=jsonb_set(d,'{accepted}',jsonb_build_object('membership_id',membership,'enrollment_fee',fee,'plus',plus,'equipment',kit,'first_month',round(price*percentage/100,2),'first_total',round(price*percentage/100,2)+fee+plus+kit,'accepted_at',now())) where id=r.id;
 return child;
end $function$;

CREATE OR REPLACE FUNCTION public.accept_reviewed_academy_request(request_uuid uuid, start_date_input date, charge_enrollment_input boolean, revision_input text, charge_plus_input boolean DEFAULT true, payment_review_input jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; context jsonb; d jsonb; q jsonb; remaining jsonb;
 child uuid; starts date; ends date; price numeric; fee numeric; plus numeric; kit numeric:=0; pct integer; first_amount numeric; accepted jsonb; member uuid; item jsonb; receipt public.payments%rowtype; paid_date date; today date:=(now() at time zone 'Europe/Madrid')::date;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Solo administración puede aceptar plazas'; end if;
 select * into strict r from public.enrollment_requests where id=request_uuid for update;
 if r.status not in ('new','contacted','interested') then raise exception 'Solicitud cerrada o ya aceptada. No se ha modificado ningún recibo'; end if;
 perform pg_advisory_xact_lock(hashtextextended(lower(btrim(r.email)),46));
 context:=public.academy_request_review_context(request_uuid);
 if context->>'child_id' is not null then perform 1 from public.children where id=(context->>'child_id')::uuid for update; end if;
 context:=public.academy_request_review_context(request_uuid);
 if revision_input is null or revision_input is distinct from context->>'revision' then raise exception 'La solicitud o la ficha ha cambiado. Recarga la revisión antes de aceptar'; end if;
 if start_date_input is null or charge_enrollment_input is null or charge_plus_input is null then raise exception 'Revisa la fecha de incorporación, la matrícula y el Plus'; end if;
 d:=r.academy_details; starts:=start_date_input; ends:=(d->'plan'->>'season_end')::date;
 price:=(d->'plan'->>'price')::numeric;
 kit:=coalesce((d->'equipment'->>'price')::numeric,0);
 if d ? 'equipment' and payment_review_input->'equipment_reviewed' is distinct from 'true'::jsonb then raise exception 'Confirma la revisión de la equipación antes de aceptar';end if;
 if payment_review_input is not null then
  if jsonb_typeof(payment_review_input)<>'object' or payment_review_input->>'payment_choice' not in ('cash','monthly_card') or payment_review_input->>'payment_choice' is null
   or jsonb_typeof(payment_review_input->'paid_months') is distinct from 'array' or jsonb_array_length(payment_review_input->'paid_months')>12
   or jsonb_typeof(payment_review_input->'history_reviewed') is distinct from 'boolean' then raise exception 'Revisa la cuota, la forma de pago y los meses abonados';end if;
  if jsonb_array_length(payment_review_input->'paid_months')>0 and not (payment_review_input->>'history_reviewed')::boolean then raise exception 'Confirma la revisión de los pagos antes de registrar efectivo';end if;
  price:=(payment_review_input->>'monthly_price')::numeric;
  if price is null or price<=0 or price>10000 or price<>round(price,2) then raise exception 'Cuota mensual no válida';end if;
  if price is distinct from (d->'plan'->>'price')::numeric and length(btrim(coalesce(payment_review_input->>'price_reason',''))) not between 5 and 500 then raise exception 'Indica el motivo de la cuota acordada';end if;
  if exists(select 1 from jsonb_array_elements(payment_review_input->'paid_months') x group by x->>'month' having count(*)>1) then raise exception 'No repitas un mes pagado';end if;
  payment_review_input:=payment_review_input||jsonb_build_object('original_price',d->'plan'->'price','original_payment_choice',d->'payment_choice');
  d:=jsonb_set(d,'{plan,price}',to_jsonb(price));
  d:=jsonb_set(d,'{payment_choice}',payment_review_input->'payment_choice');
 end if;
 if starts<(d->'plan'->>'season_start')::date or starts>ends or ends<current_date or price is null or price<=0 or price>10000 then raise exception 'La incorporación debe estar dentro de la temporada del plan'; end if;
 fee:=case when charge_enrollment_input then coalesce((d->'plan'->>'enrollment_fee')::numeric,(d->'quote'->>'enrollment_fee')::numeric) else 0 end;
 if fee is null or fee<0 or fee>10000 or fee<>round(fee,2) then raise exception 'Matrícula no válida'; end if;
 if charge_enrollment_input and (context->>'fee_exempt')::boolean then raise exception 'El jugador ya tiene historial de Academia o matrícula registrada. No vuelvas a cobrarla'; end if;
 plus:=(d->'quote'->>'plus')::numeric;
 if plus is null or plus not in (0,50) then raise exception 'Plus no válido'; end if;
 if not charge_plus_input or (context->>'plus_recorded')::boolean then plus:=0; end if;
 pct:=case when extract(day from starts)<=7 then 100 when extract(day from starts)<=15 then 75 when extract(day from starts)<=22 then 50 else 25 end;
 first_amount:=round(price*pct/100,2);
 select coalesce(jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'amount',price,'due_date',to_char(m,'YYYY-MM-DD')) order by m),'[]'::jsonb) into remaining
  from generate_series(date_trunc('month',starts)+interval '1 month',date_trunc('month',ends),interval '1 month') m;
 q:=coalesce(d->'quote','{}'::jsonb)||jsonb_build_object('percent',pct,'first_month',first_amount,'monthly_price',price,'enrollment_fee',fee,'plus',plus,'equipment',kit,'first_total',first_amount+fee+plus+kit,'remaining',remaining,'season_end',ends,'payment_day',1,'follow_up_day',5);
 d:=d||jsonb_build_object('start_date',starts,'quote',q,'admin_review',jsonb_build_object('reviewed_by',auth.uid(),'reviewed_at',now(),'charge_enrollment',charge_enrollment_input,'charge_plus',charge_plus_input,'plus_exemption_reason',case when (d->'quote'->>'plus')::numeric=50 and not charge_plus_input and not (context->>'plus_recorded')::boolean then 'already_paid_confirmed_by_admin' when (context->>'plus_recorded')::boolean then 'already_recorded' else null end,'original_start_date',d->'start_date','original_quote',d->'quote','fee_exempt_from_history',context->'fee_exempt'));
 if d ? 'equipment' then d:=jsonb_set(d,'{admin_review,equipment_reviewed}','true'::jsonb);end if;
 if payment_review_input is not null then d:=jsonb_set(d,'{admin_review,payments}',payment_review_input);end if;
 update public.enrollment_requests set academy_details=d where id=request_uuid;
 child:=public.accept_academy_request(request_uuid);
 select academy_details->'accepted' into accepted from public.enrollment_requests where id=request_uuid;
 if (accepted->>'first_total')::numeric is distinct from first_amount+fee+plus+kit then raise exception 'Los importes han cambiado. Recarga y revisa antes de aceptar'; end if;
 if payment_review_input is not null then
  member:=(accepted->>'membership_id')::uuid;
  -- Only receipts created by this acceptance can be settled here. Existing receipts remain protected.
  for item in select value from jsonb_array_elements(payment_review_input->'paid_months') loop
   if item->>'month' is null or item->>'month' !~ '^\d{4}-(0[1-9]|1[0-2])$' or item->>'month'>to_char(today,'YYYY-MM') then raise exception 'Mes abonado no válido';end if;
   paid_date:=(item->>'paid_date')::date;
   if paid_date is null or paid_date>today then raise exception 'Indica la fecha real del pago en efectivo';end if;
   select * into strict receipt from public.payments where ref_id=member and type='academy' and concept_code='monthly' and covered_month=item->>'month';
   perform public.collect_manual_batch(gen_random_uuid(),jsonb_build_array(jsonb_build_object('id',receipt.id,'version',receipt.updated_at,'amount',receipt.amount)),receipt.amount,paid_date,'cash','Pago en efectivo confirmado al revisar la solicitud '||request_uuid||' · '||(item->>'month'));
  end loop;
  if (payment_review_input->>'history_reviewed')::boolean and exists(select 1 from public.academy_memberships where id=member and history_review_required and history_reviewed_at is null) then
   perform public.complete_membership_history_review(member,'Cuotas, forma de pago y meses abonados revisados antes de aceptar. Meses en efectivo: '||coalesce((select string_agg(x->>'month',', ' order by x->>'month') from jsonb_array_elements(payment_review_input->'paid_months') x),'ninguno. Los meses no marcados siguen pendientes'));
  end if;
 end if;
 return child;
end $function$;

CREATE OR REPLACE FUNCTION public.create_enrollment_billing_request(request_input uuid, actor_input uuid, guardian_input uuid, mode_input text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.enrollment_requests%rowtype; m public.academy_memberships%rowtype; r public.billing_requests%rowtype;
 p public.payments%rowtype; ids uuid[]; first_month text; next_due date; n int:=0; initial_total bigint:=0; first_count int:=0;
begin
 if not exists(select 1 from public.profiles where id=actor_input and role in ('admin','finance')) then raise exception 'Sin permisos'; end if;
 select * into strict e from public.enrollment_requests where id=request_input;
 if e.status<>'enrolled' or e.service<>'academy' or e.academy_details->>'payment_choice' is distinct from 'monthly_card' then raise exception 'Acepta primero la plaza con tarjeta'; end if;
 select * into strict m from public.academy_memberships where id=(e.academy_details->'accepted'->>'membership_id')::uuid and child_id=e.accepted_child_id and status in ('active','pending_payment');
 if not exists(select 1 from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id where g.id=guardian_input and cg.child_id=m.child_id and g.user_id is not null and lower(btrim(g.email))=lower(btrim(e.email))) then raise exception 'Tutor no vinculado'; end if;
 perform pg_advisory_xact_lock(hashtextextended(m.child_id::text,2));
 select * into r from public.billing_requests where id=request_input;
 if found then
  if r.state in ('cancelling','cancelled') or (r.child_id,r.guardian_id,r.mode,r.kind) is distinct from (m.child_id,guardian_input,mode_input,'subscription'::text) then raise exception 'Solicitud anterior distinta: revisión manual'; end if;
  return r.id;
 end if;
 first_month:=to_char(m.start_date,'YYYY-MM'); next_due:=(date_trunc('month',m.start_date)+interval '1 month')::date;
 perform 1 from public.payments where ref_id=m.id order by id for update;
 for p in select * from public.payments where ref_id=m.id order by due_date,id loop
  if p.child_id is distinct from m.child_id or p.type<>'academy' or p.status not in ('pending','failed','paid') or p.concept_code not in ('monthly','registration','plus','kit') or p.concept_code is null then raise exception 'Revisa los recibos antes de preparar el pago inicial'; end if;
  if p.concept_code='monthly' and p.covered_month is distinct from first_month then
   if p.amount is distinct from m.monthly_price or p.due_date is distinct from (next_due+make_interval(months=>n))::date or p.covered_month is distinct from to_char(p.due_date,'YYYY-MM') or p.due_date>m.end_date then raise exception 'Mensualidades futuras no válidas'; end if;
   n:=n+1;
  else
   initial_total:=initial_total+(p.amount*100)::bigint;
   if p.concept_code='monthly' then first_count:=first_count+1; end if;
  end if;
 end loop;
 if first_count<>1 or initial_total<50 or initial_total is distinct from ((e.academy_details->'accepted'->>'first_total')::numeric*100)::bigint then raise exception 'Revisa el importe inicial'; end if;
 if (next_due+make_interval(months=>n))::date<=m.end_date then raise exception 'Faltan mensualidades'; end if;
 select array_agg(id order by id) into ids from public.payments where ref_id=m.id and status in ('pending','failed');
 if coalesce(cardinality(ids),0)=0 then return null;end if;
 -- Reuse locking, ownership, immutable snapshots and overlap/manual-payment guards.
 perform public.create_billing_request(request_input,actor_input,m.child_id,guardian_input,'payment',mode_input,('Academia · '||coalesce(m.plan_snapshot->>'name','Alta y mensualidades'))::varchar(150),ids);
 update public.billing_request_items i set phase='initial' from public.payments receipt where i.request_id=request_input and i.payment_id=receipt.id and (receipt.concept_code in ('registration','plus','kit') or receipt.covered_month<=greatest(first_month,to_char(now() at time zone 'Europe/Madrid','YYYY-MM')));
 if exists(select 1 from (select due_date,row_number() over(order by due_date)-1 n,min(due_date) over() first_due from public.billing_request_items where request_id=request_input and phase='recurring') x where x.due_date<>(x.first_due+make_interval(months=>x.n::int))::date) then raise exception 'Revisa el calendario de cuotas pendientes';end if;
 select min(due_date) into next_due from public.billing_request_items where request_id=request_input and phase='recurring';
 update public.billing_requests set kind='subscription',expires_at=case when next_due is not null then least(expires_at,(next_due::timestamp at time zone 'UTC')-interval '1 hour') else expires_at end where id=request_input;
 return request_input;
end $function$;

CREATE OR REPLACE FUNCTION public.prepare_family_billing(batch_input uuid, actor_input uuid, mode_input text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.enrollment_requests%rowtype; m public.academy_memberships%rowtype; p public.payments%rowtype;
 r public.billing_requests%rowtype; guardian uuid; email_value text; child_ids uuid[]:='{}'; ids uuid[]:='{}'; initial_ids uuid[]:='{}';
 expected numeric:=0; first_count int; recurring_count int; initial_total numeric; n int; next_due date; first_due date;
 total bigint:=0; earliest date; email_count int; monthly_count int;
begin
 if not exists(select 1 from public.profiles where id=actor_input and role='admin') then raise exception 'Solo administración puede preparar el pago familiar';end if;
 if mode_input is null or mode_input not in ('test','live') then raise exception 'Entorno no válido';end if;
 perform 1 from public.family_billing_batches where id=batch_input for update;
 if not found then raise exception 'Solicitud familiar no disponible';end if;
 -- Stable order also serializes overlapping legacy request preparations.
 perform 1 from public.enrollment_requests where id in(select request_id from public.family_billing_members where batch_id=batch_input) order by id for update;
 select * into r from public.billing_requests where id=batch_input;
 if found then
  if r.mode<>mode_input or r.state in ('cancelled','cancelling') or (r.state='ready' and r.expires_at<=now()) then raise exception 'El enlace familiar necesita revisión; no se crea otro cobro';end if;
  return jsonb_build_object('status','ready','requestId',r.id);
 end if;
 select count(*) into n from public.enrollment_requests where id in(select request_id from public.family_billing_members where batch_id=batch_input) and status in ('new','contacted','interested');
 if n>0 then return jsonb_build_object('status','waiting_family','pending',n,'batchId',batch_input);end if;
 select count(distinct lower(btrim(email))),min(lower(btrim(email))) into email_count,email_value from public.enrollment_requests where id in(select request_id from public.family_billing_members where batch_id=batch_input);
 if email_count<>1 then raise exception 'Las solicitudes no pertenecen a la misma familia';end if;
 select count(*),min(id::text)::uuid into n,guardian from public.guardians where lower(btrim(email))=email_value;
 if n<>1 or not exists(select 1 from public.guardians where id=guardian and user_id is not null) then raise exception 'Revisa el acceso familiar antes de preparar el enlace';end if;
 for e in select * from public.enrollment_requests where id in(select request_id from public.family_billing_members where batch_id=batch_input) order by id loop
  if e.status='lost' then continue;end if;
  if e.status<>'enrolled' or e.service<>'academy' then raise exception 'Resuelve todas las solicitudes de Academia';end if;
  if e.academy_details->>'payment_choice'='cash' then continue;end if;
  if e.academy_details->>'payment_choice' is distinct from 'monthly_card' then raise exception 'Forma de pago no válida';end if;
  select * into strict m from public.academy_memberships where id=(e.academy_details->'accepted'->>'membership_id')::uuid and child_id=e.accepted_child_id and status in ('active','pending_payment');
  if m.child_id=any(child_ids) or not exists(select 1 from public.child_guardians where child_id=m.child_id and guardian_id=guardian) then raise exception 'Revisa los vínculos de cada jugador';end if;
  child_ids:=array_append(child_ids,m.child_id);
  expected:=expected+(e.academy_details->'accepted'->>'first_total')::numeric;
 end loop;
 if cardinality(child_ids)=0 then return jsonb_build_object('status','no_card','batchId',batch_input);end if;
 -- Match existing checkout lock order: child advisory locks, payments, request, attempts.
 for guardian in select unnest(child_ids) order by 1 loop perform pg_advisory_xact_lock(hashtextextended(guardian::text,2));end loop;
 select id into strict guardian from public.guardians where lower(btrim(email))=email_value;
 perform 1 from public.payments where ref_id in(select (er.academy_details->'accepted'->>'membership_id')::uuid from public.enrollment_requests er join public.family_billing_members f on f.request_id=er.id where f.batch_id=batch_input and er.status='enrolled' and er.academy_details->>'payment_choice'='monthly_card') order by id for update;
 for e in select er.* from public.enrollment_requests er join public.family_billing_members f on f.request_id=er.id where f.batch_id=batch_input and er.status='enrolled' and er.academy_details->>'payment_choice'='monthly_card' order by er.id loop
  select * into strict m from public.academy_memberships where id=(e.academy_details->'accepted'->>'membership_id')::uuid;
  first_count:=0;recurring_count:=0;initial_total:=0;next_due:=(date_trunc('month',m.start_date)+interval '1 month')::date;
  for p in select * from public.payments where ref_id=m.id order by due_date,id loop
   if p.child_id is distinct from m.child_id or p.type<>'academy' or p.status not in ('pending','failed','paid') or p.concept_code is null or p.concept_code not in ('monthly','registration','plus','kit') or p.amount<0.50 or p.amount*100<>trunc(p.amount*100) or p.due_date is null then raise exception 'Revisa los recibos nuevos antes de agruparlos';end if;
   if p.status<>'paid' and exists(select 1 from public.manual_receipt_allocations where payment_id=p.id) then raise exception 'Hay pagos manuales: conservar gestión individual';end if;
   if exists(select 1 from public.receipt_checkout_attempts where payment_id=p.id and state in ('creating','open','paid')) or exists(select 1 from public.academy_checkout_contracts where membership_id=m.id and state not in ('expired','cancelled')) or exists(select 1 from public.billing_request_items where payment_id=p.id) then raise exception 'Hay enlaces o pagos anteriores. No se modifican ni se agrupan automáticamente';end if;
   if p.concept_code='monthly' and p.covered_month is distinct from to_char(m.start_date,'YYYY-MM') then
    if p.amount is distinct from m.monthly_price or p.due_date is distinct from (next_due+make_interval(months=>recurring_count))::date or p.covered_month is distinct from to_char(p.due_date,'YYYY-MM') or p.due_date>m.end_date then raise exception 'Mensualidades futuras no válidas';end if;
    recurring_count:=recurring_count+1;

   else
    initial_total:=initial_total+p.amount;
    if p.concept_code='monthly' then first_count:=first_count+1;end if;
   end if;
   if p.status='paid' then continue;end if;
   if p.concept_code in ('registration','plus','kit') or p.covered_month<=greatest(to_char(m.start_date,'YYYY-MM'),to_char(now() at time zone 'Europe/Madrid','YYYY-MM')) then
    initial_ids:=array_append(initial_ids,p.id);
   else earliest:=least(earliest,p.due_date);end if;
   ids:=array_append(ids,p.id);total:=total+(p.amount*100)::bigint;
  end loop;
  if first_count<>1 or initial_total is distinct from (e.academy_details->'accepted'->>'first_total')::numeric or (next_due+make_interval(months=>recurring_count))::date<=m.end_date then raise exception 'Importes o mensualidades incompletos';end if;
 end loop;
 if cardinality(ids)=0 then return jsonb_build_object('status','paid','batchId',batch_input);end if;
 if total not between 50 and 100000000 or cardinality(ids)>180 then raise exception 'Importe familiar no válido';end if;
 -- At most ten contiguous months; allows different start dates and monthly totals.
 select count(distinct due_date),min(due_date) into monthly_count,first_due from public.payments where id=any(ids) and not(id=any(initial_ids));
 if monthly_count>10 or exists(select 1 from (select due_date,row_number() over(order by due_date)-1 as n from public.payments where id=any(ids) and not(id=any(initial_ids)) group by due_date) s where s.due_date<>(first_due+make_interval(months=>s.n::int))::date) then raise exception 'Revisa el calendario mensual familiar';end if;
 insert into public.billing_requests(id,child_id,guardian_id,created_by,kind,mode,title,total_cents,expires_at,recipient_email)
 values(batch_input,child_ids[1],guardian,actor_input,'subscription',mode_input,'Academia · Pago familiar conjunto',total,case when earliest is null then now()+interval '7 days' else least(now()+interval '7 days',(earliest::timestamp at time zone 'UTC')-interval '1 hour') end,email_value);
 insert into public.billing_request_items(request_id,payment_id,position,amount_cents,due_date,snapshot,phase)
 select batch_input,receipt.id,row_number() over(order by case when receipt.id=any(initial_ids) then 0 else 1 end,receipt.due_date,receipt.child_id,receipt.id),(receipt.amount*100)::bigint,receipt.due_date,
 jsonb_build_object('amount',receipt.amount,'description',receipt.description,'due_date',receipt.due_date,'child_id',receipt.child_id,'child_name',c.full_name,'ref_id',receipt.ref_id,'type',receipt.type,'covered_month',receipt.covered_month),case when receipt.id=any(initial_ids) then 'initial' else 'recurring' end
 from public.payments receipt join public.children c on c.id=receipt.child_id where receipt.id=any(ids);
 return jsonb_build_object('status','ready','requestId',batch_input);
end $function$;
