-- Academy: all January 2027 incorporations pay their full monthly fee.
-- Holiday sessions are recovered. No data migration. Preserve existing receipts and permissions.

do $guard$ begin
 if md5(pg_get_functiondef('public.accept_academy_request(uuid)'::regprocedure)) <> '80591a8340f6960fd89a865b2e1b75ad' then raise exception 'Definición inesperada: accept_academy_request'; end if;
end $guard$;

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
 percentage:=case when starts>=date '2027-01-01' and starts<date '2027-02-01' then 100 when extract(day from starts)<=7 then 100 when extract(day from starts)<=15 then 75 when extract(day from starts)<=22 then 50 else 25 end;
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

do $guard$ begin
 if md5(pg_get_functiondef('public.accept_reviewed_academy_request(uuid,date,boolean,text,boolean,jsonb)'::regprocedure)) <> '0ae0b4d4b2c3eacf389aaadd5864336e' then raise exception 'Definición inesperada: accept_reviewed_academy_request'; end if;
end $guard$;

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
 if starts>=date '2027-01-01' and starts<date '2027-02-01' and payment_review_input->>'january_2027_full_fee' is distinct from 'true' then raise exception 'La cuota de enero ha cambiado. Recarga la revisión antes de aceptar'; end if;
 pct:=case when starts>=date '2027-01-01' and starts<date '2027-02-01' then 100 when extract(day from starts)<=7 then 100 when extract(day from starts)<=15 then 75 when extract(day from starts)<=22 then 50 else 25 end;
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

do $guard$ begin
 if md5(pg_get_functiondef('public.assign_family_plan_v2(uuid,uuid,uuid,timestamp with time zone,date,integer,numeric,text,boolean,numeric,uuid,uuid)'::regprocedure)) <> 'b2fbab0ccf5d6e4280827f2c91e21387' then raise exception 'Definición inesperada: assign_family_plan_v2'; end if;
end $guard$;

CREATE OR REPLACE FUNCTION public.assign_family_plan_v2(p_request_id uuid, p_child_id uuid, p_plan_id uuid, p_plan_version timestamp with time zone, p_start date, p_due_day integer, p_discount numeric, p_promotion text, p_enrollment boolean, p_plus numeric, p_team_id uuid DEFAULT NULL::uuid, p_second_team_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_plan public.membership_plans%rowtype;
  v_existing public.academy_memberships%rowtype;
  v_id uuid;
  v_end date;
  v_interval integer;
  v_duration integer;
  v_cents bigint;
  v_gross bigint;
  v_offset integer;
  v_index integer;
  v_month text;
  v_due date;
  v_origin date;
  v_percent integer := 100;
  v_first_cents bigint;
  v_child public.children%rowtype;
  v_team public.teams%rowtype;
  v_teams uuid[];
  v_group_snapshot jsonb := '[]';
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo administración puede asignar planes';
  end if;
  if p_request_id is null or p_child_id is null or p_plan_id is null or p_start is null
     or p_due_day is null or p_due_day not between 1 and 28
     or p_discount is null or p_discount < 0 or p_discount <> round(p_discount,2)
     or p_plus is null or p_plus not in (0,50)
     or p_enrollment is null then
    raise exception 'Revisa el mes de inicio, vencimiento e importes';
  end if;
  -- Serializes simultaneous assignments for one child.
  select * into v_child from public.children where id=p_child_id and archived_at is null for update;
  if not found then raise exception 'Alumno no encontrado'; end if;
  select * into v_existing from public.academy_memberships where assignment_request_id=p_request_id;
  if found then
    if v_existing.child_id<>p_child_id or v_existing.plan_id<>p_plan_id then
      raise exception 'Solicitud de asignación reutilizada';
    end if;
    return v_existing.id;
  end if;
  select * into v_plan from public.membership_plans where id=p_plan_id for share;
  if not found or not v_plan.is_active then raise exception 'Plan no disponible'; end if;
  if p_plan_version is distinct from v_plan.updated_at then
    raise exception 'El plan ha cambiado. Recarga y revisa de nuevo los importes';
  end if;
  if v_plan.price is null or v_plan.price<0 or v_plan.price>1000000
     or v_plan.duration_months not between 1 and 60 or p_discount>v_plan.price then
    raise exception 'Revisa el precio y la duración del plan';
  end if;
  if p_discount>0 and length(trim(coalesce(p_promotion,'')))=0 then
    raise exception 'Indica el motivo del descuento';
  end if;
  if exists(select 1 from public.payments where child_id=p_child_id and type='academy'
    and covered_month is null and status in ('paid','pending','failed','overdue') and amount>0
    and (concept_code is null or concept_code='monthly')) then
    raise exception 'Hay pagos antiguos sin mes o concepto. Revisa el historial antes de crear nuevas cuotas';
  end if;
  if p_enrollment and exists(select 1 from public.payments where child_id=p_child_id
    and type='academy' and concept_code in ('registration','enrollment') and status not in ('cancelled','refunded')) then
    raise exception 'Ya existe una matrícula. Desmarca la matrícula y revisa su estado';
  end if;
  v_origin := date_trunc('month',p_start)::date;
  if v_plan.frequency='mensual' then
    if p_due_day<>1 then raise exception 'Las mensualidades vencen el día 1'; end if;
    if p_start>=date '2027-01-01' and p_start<date '2027-02-01' and current_setting('academy.january_2027_full_fee',true) is distinct from 'true' then raise exception 'La cuota de enero ha cambiado. Recarga antes de asignar el plan'; end if;
    v_percent := case when p_start>=date '2027-01-01' and p_start<date '2027-02-01' then 100 when extract(day from p_start)<=7 then 100 when extract(day from p_start)<=15 then 75 when extract(day from p_start)<=22 then 50 else 25 end;
  elsif p_start<>v_origin then raise exception 'Los planes no mensuales deben empezar el primer día del mes'; end if;
  v_duration := v_plan.duration_months;
  if v_plan.season_start is not null then
    if p_start < v_plan.season_start or p_start > v_plan.season_end then
      raise exception 'La incorporación debe estar dentro de la temporada';
    end if;
    v_duration := (extract(year from v_plan.season_end)::int-extract(year from p_start)::int)*12
      +extract(month from v_plan.season_end)::int-extract(month from p_start)::int+1;
    if v_duration < 1 or v_duration > v_plan.duration_months then raise exception 'Duración fuera de temporada'; end if;
  end if;
  v_interval := case v_plan.frequency when 'mensual' then 1 when 'trimestral' then 3
    when 'anual' then 12 when 'temporada' then v_duration end;
  if v_interval is null or v_duration % v_interval <> 0 then
    raise exception 'La duración debe contener periodos completos. Usa pago de temporada para un único importe total';
  end if;
  v_end := (v_origin + make_interval(months=>v_duration))::date - 1;
  if v_plan.season_end is not null and v_end<>v_plan.season_end then raise exception 'La temporada debe finalizar el último día del mes'; end if;
  if exists(select 1 from public.academy_memberships where child_id=p_child_id
      and status in ('active','paused','pending_payment') and start_date<=v_end and end_date>=p_start) then
    raise exception 'El alumno ya tiene un plan en ese periodo. Revisa su ficha antes de asignar otro';
  end if;
  if exists(select 1 from public.payments where child_id=p_child_id and concept_code='monthly'
      and status not in ('cancelled','refunded') and covered_month between to_char(p_start,'YYYY-MM') and to_char(v_end,'YYYY-MM')) then
    raise exception 'Ya hay cuotas registradas para esos meses. No se ha modificado ningún pago';
  end if;
  -- A selected Plus is one annual supplement, never a monthly charge.
  if p_plus > 0 and exists(
    select 1 from public.payments where child_id=p_child_id and concept_code='plus'
      and status not in ('cancelled','refunded')
      and (due_date is null or
        (v_plan.season_start is not null and due_date between v_plan.season_start and v_plan.season_end) or
        (v_plan.season_start is null and due_date > p_start-interval '1 year' and due_date < p_start+interval '1 year'))
  ) then
    raise exception 'Ya hay un Plus anual registrado o pendiente de revisar. Desmarca Plus para evitar duplicarlo';
  end if;
  if v_plan.sessions_per_week is not null and p_team_id is null then raise exception 'Selecciona el grupo principal'; end if;
  if v_plan.sessions_per_week=2 and p_second_team_id is null then raise exception 'Selecciona también el domingo'; end if;
  if p_second_team_id is not null and (v_plan.sessions_per_week is distinct from 2 or p_team_id=p_second_team_id) then raise exception 'Revisa los dos grupos del plan'; end if;
  v_teams:=array_remove(array[p_team_id,p_second_team_id],null);
  -- Lock in deterministic order before capacity checks to serialize two-group registrations.
  perform 1 from public.teams where id=any(v_teams) order by id for update;
  foreach v_id in array v_teams loop
    select * into v_team from public.teams where id=v_id and status='active';
    if not found then raise exception 'Grupo no disponible'; end if;
    if v_plan.sessions_per_week is not null then
      if coalesce((v_team.public_offer->>'published')::boolean,false)=false then raise exception 'Grupo no publicado'; end if;
      if v_plan.sessions_per_week=2 and ((v_id=p_second_team_id and (v_team.public_offer->>'kind') is distinct from 'sunday') or (v_id=p_team_id and v_team.public_offer->>'kind'='sunday')) then raise exception 'Elige un grupo entre semana y otro de domingo'; end if;
      if v_team.public_offer->>'birth_from' is not null and v_team.public_offer->>'birth_to' is not null and
        (coalesce(extract(year from v_child.birth_date)::int,v_child.birth_year) is null or coalesce(extract(year from v_child.birth_date)::int,v_child.birth_year) not between (v_team.public_offer->>'birth_from')::int and (v_team.public_offer->>'birth_to')::int) then raise exception 'La edad no corresponde al grupo'; end if;
    end if;
    if v_team.max_players is not null and (select count(distinct c.id) from public.children c where c.archived_at is null and c.id<>p_child_id and (
      (c.team_id=v_id and not exists(select 1 from public.academy_group_assignments ga where ga.child_id=c.id and ga.team_id=v_id)) or
      exists(select 1 from public.academy_group_assignments ga join public.academy_memberships m on m.id=ga.membership_id where ga.child_id=c.id and ga.team_id=v_id and m.status in ('active','pending_payment') and m.start_date<=v_end and m.end_date>=p_start)
    ))>=v_team.max_players then raise exception 'Grupo completo'; end if;
    v_group_snapshot:=v_group_snapshot||jsonb_build_array(jsonb_build_object('id',v_id,'name',v_team.name,'schedule',v_team.schedule,'public_offer',v_team.public_offer));
  end loop;
  if p_team_id is not null then update public.children set team_id=p_team_id,category_id=(select category_id from public.teams where id=p_team_id) where id=p_child_id; end if;
  insert into public.academy_memberships(child_id,plan_id,start_date,end_date,status,payment_status,
    payment_method,monthly_price,assignment_request_id,plan_snapshot)
  values(p_child_id,p_plan_id,p_start,v_end,'active','pending','cash',v_plan.price-p_discount,p_request_id,
    jsonb_build_object('name',v_plan.name,'description',v_plan.description,'frequency',v_plan.frequency,
      'duration_months',v_duration,'season_start',v_plan.season_start,'season_end',v_plan.season_end,'period_price',v_plan.price,'discount_per_period',p_discount,
      'promotion',left(trim(coalesce(p_promotion,'')),200),'enrollment_fee',case when p_enrollment then v_plan.enrollment_fee else 0 end,
      'plus',p_plus,'due_day',p_due_day,'team_id',p_team_id,'assigned_by',auth.uid(),'manual_v2',true,'start_date',p_start,'first_percent',v_percent,'groups',v_group_snapshot))
  returning id into v_id;
  insert into public.academy_group_assignments(membership_id,team_id,child_id) select v_id,t,p_child_id from unnest(v_teams) t;
  v_cents := round((v_plan.price-p_discount)*100);
  v_gross := round(v_plan.price*100);
  for v_offset in 0..v_duration-1 loop
    v_index := v_offset % v_interval;
    v_month := to_char(v_origin+make_interval(months=>v_offset),'YYYY-MM');
    v_due := case when v_offset=0 and v_plan.frequency='mensual' then greatest(p_start,(now() at time zone 'Europe/Madrid')::date) else (v_origin+make_interval(months=>v_offset-v_index))::date+p_due_day-1 end;
    v_first_cents := case when v_offset=0 and v_plan.frequency='mensual' then round(v_cents*v_percent/100.0) else v_cents end;
    insert into public.payments(type,ref_id,child_id,amount,gross_amount,discount_amount,
      promotion_label,status,method,due_date,concept_code,covered_month,description)
    values('academy',v_id,p_child_id,
      (v_first_cents/v_interval+case when v_index<v_first_cents%v_interval then 1 else 0 end)::numeric/100,
      (v_gross/v_interval+case when v_index<v_gross%v_interval then 1 else 0 end)::numeric/100,
      ((v_gross/v_interval+case when v_index<v_gross%v_interval then 1 else 0 end)-
       (v_first_cents/v_interval+case when v_index<v_first_cents%v_interval then 1 else 0 end))::numeric/100,
      nullif(concat_ws(' · ',nullif(left(trim(p_promotion),200),''),case when v_offset=0 and v_percent<100 then 'Cuota de incorporación · '||v_percent||' %' end),''),case when v_cents=0 then 'paid' else 'pending' end,
      null,v_due,'monthly',v_month,v_plan.name||' · mes '||v_month);
  end loop;
  if p_enrollment and v_plan.enrollment_fee>0 then
    insert into public.payments(type,ref_id,child_id,amount,status,method,due_date,concept_code,description)
    values('academy',v_id,p_child_id,v_plan.enrollment_fee,'pending',null,case when v_plan.frequency='mensual' then greatest(p_start,(now() at time zone 'Europe/Madrid')::date) else p_start+p_due_day-1 end,'registration','Matrícula · '||v_plan.name);
  end if;
  if p_plus>0 then
    insert into public.payments(type,ref_id,child_id,amount,status,method,due_date,concept_code,description)
    values('academy',v_id,p_child_id,p_plus,'pending',null,case when v_plan.frequency='mensual' then greatest(p_start,(now() at time zone 'Europe/Madrid')::date) else p_start+p_due_day-1 end,'plus','Plan Plus · pago anual único');
  end if;
  return v_id;
end;
$function$;

do $guard$ begin
 if md5(pg_get_functiondef('public.complete_academy_request(uuid,jsonb,boolean,text)'::regprocedure)) <> '9e7d2a3f1c119a9790abc1131586e72c' then raise exception 'Definición inesperada: complete_academy_request'; end if;
end $guard$;

CREATE OR REPLACE FUNCTION public.complete_academy_request(request_uuid uuid, details_input jsonb, charge_enrollment_input boolean, revision_input text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; p public.membership_plans%rowtype; t public.teams%rowtype;
 ctx jsonb; g jsonb; d jsonb; q jsonb; remaining jsonb; starts date; ends date; pct integer; first_amount numeric; fee numeric; extra numeric; group_ids uuid[]:='{}'; field_count int:=0; sunday_count int:=0; birth_year int;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Solo administración puede completar solicitudes'; end if;
 select * into strict r from public.enrollment_requests where id=request_uuid for update;
 ctx:=public.academy_request_completion_context(request_uuid);
 if revision_input is null or revision_input is distinct from ctx->>'revision' then raise exception 'La solicitud ha cambiado. Recarga antes de guardar'; end if;
 if charge_enrollment_input is null or details_input->>'payment_choice' is null or details_input->>'payment_choice' not in ('cash','monthly_card') then raise exception 'Elige matrícula y pago en efectivo o tarjeta'; end if;
 select * into p from public.membership_plans where id=(details_input->'plan'->>'id')::uuid for share;
 if not found or p.is_active is not true or p.sessions_per_week not in (1,2) or p.price is null or p.price<=0 or p.enrollment_fee is null then raise exception 'Plan no disponible'; end if;
 if details_input->'plan'->>'name' is distinct from p.name
  or (details_input->'plan'->>'price')::numeric is distinct from p.price
  or (details_input->'plan'->>'enrollment_fee')::numeric is distinct from p.enrollment_fee
  or (details_input->'plan'->>'season_start')::date is distinct from p.season_start
  or (details_input->'plan'->>'season_end')::date is distinct from p.season_end
  or (details_input->'plan'->>'sessions_per_week')::integer is distinct from p.sessions_per_week
  or (details_input->'plan'->>'updated_at')::timestamptz is distinct from p.updated_at then raise exception 'La tarifa ha cambiado. Recarga y revisa los importes'; end if;
 starts:=(details_input->>'start_date')::date; ends:=p.season_end;
 if starts is null or starts<p.season_start or starts>ends or ends<current_date then raise exception 'La incorporación debe estar dentro de la temporada'; end if;
 if jsonb_typeof(details_input->'groups') is distinct from 'array' or jsonb_array_length(details_input->'groups') is distinct from p.sessions_per_week then raise exception 'Selecciona los grupos del plan'; end if;
 birth_year:=extract(year from r.birth_date)::int;
 for g in select value from jsonb_array_elements(details_input->'groups') loop
  if (g->>'id')::uuid=any(group_ids) then raise exception 'No repitas el mismo grupo'; end if;
  group_ids:=array_append(group_ids,(g->>'id')::uuid);
  select * into t from public.teams where id=(g->>'id')::uuid for share;
  if not found or t.status<>'active' or (t.public_offer->>'published')::boolean is not true then raise exception 'Grupo no disponible'; end if;
  if g->>'name' is distinct from t.name or g->>'schedule' is distinct from t.schedule or g->'public_offer' is distinct from t.public_offer then raise exception 'El grupo u horario ha cambiado. Recarga antes de guardar'; end if;
  if t.public_offer->>'birth_from' is not null and (birth_year<(t.public_offer->>'birth_from')::int or birth_year>(t.public_offer->>'birth_to')::int) then raise exception 'El grupo no corresponde al año de nacimiento'; end if;
  if t.public_offer->>'kind'='sunday' then sunday_count:=sunday_count+1;else field_count:=field_count+1;end if;
 end loop;
 if p.sessions_per_week=2 and (sunday_count<>1 or field_count<>1) then raise exception 'Dos sesiones incluyen un grupo entre semana y otro el domingo'; end if;
 extra:=(details_input->'quote'->>'plus')::numeric;
 if extra is null or extra not in (0,50) then raise exception 'Plus no válido'; end if;
 if starts>=date '2027-01-01' and starts<date '2027-02-01' and details_input->'quote'->>'percent' is distinct from '100' then raise exception 'La cuota de enero ha cambiado. Recarga antes de guardar'; end if;
 pct:=case when starts>=date '2027-01-01' and starts<date '2027-02-01' then 100 when extract(day from starts)<=7 then 100 when extract(day from starts)<=15 then 75 when extract(day from starts)<=22 then 50 else 25 end;
 first_amount:=round(p.price*pct/100,2);fee:=case when charge_enrollment_input then p.enrollment_fee else 0 end;
 select coalesce(jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'amount',p.price,'due_date',to_char(m,'YYYY-MM-DD')) order by m),'[]'::jsonb) into remaining
  from generate_series(date_trunc('month',starts)+interval '1 month',date_trunc('month',ends),interval '1 month') m;
 q:=jsonb_build_object('percent',pct,'first_month',first_amount,'monthly_price',p.price,'enrollment_fee',fee,'plus',extra,'first_total',first_amount+fee+extra,'remaining',remaining,'season_end',ends,'payment_day',1,'follow_up_day',5);
 d:=jsonb_build_object('version',details_input->'version','plan',details_input->'plan','groups',details_input->'groups','start_date',starts,'payment_choice',details_input->'payment_choice','quote',q,
  'admin_completion',jsonb_build_object('source','legacy_request','completed_by',auth.uid(),'completed_at',now(),'charge_enrollment',charge_enrollment_input));
 update public.enrollment_requests set academy_details=d where id=request_uuid;
 -- Validate family identity before committing; duplicates do not create a half-saved draft.
 perform public.academy_request_review_context(request_uuid);
end $function$;

do $guard$ begin
 if md5(pg_get_functiondef('public.prepare_parent_monthly_choice(uuid,uuid,text,uuid[],integer)'::regprocedure)) <> 'e88df20f4c3e5d0e40b88b2daff4818c' then raise exception 'Definición inesperada: prepare_parent_monthly_choice'; end if;
end $guard$;

CREATE OR REPLACE FUNCTION public.prepare_parent_monthly_choice(owner_input uuid, guardian_input uuid, mode_input text, children_input uuid[], day_input integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
   first_percentage:=case when m.start_date>=date '2027-01-01' and m.start_date<date '2027-02-01' then coalesce((m.plan_snapshot->>'first_percent')::integer,(m.plan_snapshot->'offering'->'quote'->>'percent')::integer,case when extract(day from m.start_date)<=7 then 100 when extract(day from m.start_date)<=15 then 75 when extract(day from m.start_date)<=22 then 50 else 25 end) when extract(day from m.start_date)<=7 then 100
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
end $function$;

-- New client explicitly acknowledges this rule; old clients cannot silently assign a changed January amount.
CREATE FUNCTION public.assign_family_plan_v4(
 p_request_id uuid,p_child_id uuid,p_plan_id uuid,p_plan_version timestamptz,p_start date,
 p_due_day integer,p_discount numeric,p_promotion text,p_enrollment boolean,p_plus numeric,
 p_team_id uuid,p_second_team_id uuid,p_payment_method text,p_january_2027_full_fee boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administración puede asignar planes'; END IF;
 IF p_start>=date '2027-01-01' AND p_start<date '2027-02-01' AND p_january_2027_full_fee IS DISTINCT FROM true THEN RAISE EXCEPTION 'La cuota de enero ha cambiado. Recarga antes de asignar el plan'; END IF;
 PERFORM set_config('academy.january_2027_full_fee',coalesce(p_january_2027_full_fee,false)::text,true);
 RETURN public.assign_family_plan_v3(p_request_id,p_child_id,p_plan_id,p_plan_version,p_start,p_due_day,p_discount,p_promotion,p_enrollment,p_plus,p_team_id,p_second_team_id,p_payment_method);
END $$;
REVOKE ALL ON FUNCTION public.assign_family_plan_v4(uuid,uuid,uuid,timestamptz,date,integer,numeric,text,boolean,numeric,uuid,uuid,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.assign_family_plan_v4(uuid,uuid,uuid,timestamptz,date,integer,numeric,text,boolean,numeric,uuid,uuid,text,boolean) TO authenticated;
