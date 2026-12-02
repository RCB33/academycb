-- Final section acceptance: service-only gateway, fresh database permissions.
-- Legacy admin RPCs and payment confirmation permissions stay unchanged.
-- Private implementations retain the existing identity/link/receipt checks.
CREATE OR REPLACE FUNCTION private.section_accept_campus_request(actor_input uuid, request_uuid uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; c uuid; e uuid; matches integer; campus_status text;
begin

 select * into r from public.enrollment_requests where id=request_uuid for update;
 if not found or r.service<>'campus' then raise exception 'Solicitud de campus no encontrada';end if;
 select enrollment_id into e from public.campus_request_links where request_id=request_uuid;
 if e is not null then return e;end if;
 if r.status in ('enrolled','lost') then raise exception 'Revisa esta solicitud antes de aceptarla: ya está cerrada';end if;
 select status into campus_status from public.campuses where id=r.activity_id for update;
 if not found or campus_status<>'published' then raise exception 'El campus no está abierto';end if;
 perform pg_advisory_xact_lock(hashtextextended(lower(btrim(r.email)),46));
 c:=private.section_convert_enrollment_request(actor_input,request_uuid);
 select id into e from public.campus_enrollments where campus_id=r.activity_id and child_id=c;
 if e is not null and exists(select 1 from public.campus_enrollments where id=e and status='cancelled') then raise exception 'Ya existe una inscripción cancelada. Revísala antes de reactivarla';end if;
 if e is null then
   insert into public.campus_enrollments(campus_id,child_id,status,emergency_contact,emergency_phone,notes) values(r.activity_id,c,'pending_payment',r.guardian_name,r.phone,r.notes) returning id into e;
 end if;
 insert into public.campus_request_links(request_id,enrollment_id,accepted_by) values(request_uuid,e,actor_input);
 return e;
end $function$
;
revoke all on function private.section_accept_campus_request(uuid,uuid) from public,anon,authenticated;
grant execute on function private.section_accept_campus_request(uuid,uuid) to service_role;

CREATE OR REPLACE FUNCTION private.section_accept_travel_tournament_request(actor_input uuid, request_uuid uuid, expected_version text, expected_total integer, expected_plan text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; t public.tournaments_internal%rowtype; child uuid; player uuid; payment uuid; total integer;
begin

 select * into strict r from public.enrollment_requests where id=request_uuid for update;
 if r.service<>'tournament' or r.tournament_details is null then raise exception 'Solicitud de torneo no válida'; end if;
 if r.status='enrolled' and r.tournament_details->'accepted'->>'player_id' is not null then return r.accepted_child_id; end if;
 if r.status not in ('new','contacted','interested') then raise exception 'Esta solicitud está cerrada'; end if;
 if r.tournament_details->>'offer_version' is distinct from expected_version or (r.tournament_details->>'total_cents')::integer is distinct from expected_total
   or r.tournament_details->>'plan_choice' is distinct from expected_plan then raise exception 'La solicitud ha cambiado. Recarga y revisa las cuotas'; end if;
 select sum(value::integer) into total from jsonb_array_elements_text(r.tournament_details->'installments_cents');
 if total is null or total<>expected_total or r.tournament_details->>'payment_choice'<>'transfer' then raise exception 'Revisa las cuotas de la solicitud'; end if;
 select * into strict t from public.tournaments_internal where id=r.activity_id for update;
 if t.status<>'open' or t.end_date<current_date then raise exception 'El torneo no está abierto'; end if;
 if (select count(*) from public.tournament_players where tournament_id=t.id and status='confirmed')>=t.capacity then raise exception 'Revisa la capacidad del torneo'; end if;
 child:=private.section_convert_enrollment_request(actor_input,request_uuid);
 if exists(select 1 from public.tournament_players where tournament_id=t.id and child_id=child) then raise exception 'El jugador ya tiene una vinculación a este torneo. Revisa su ficha'; end if;
 insert into public.tournament_players(tournament_id,child_id,status,notes) values(t.id,child,'selected',r.notes) returning id into player;
 -- A pending manual receivable is not a collection. No dates are invented and no bank transaction runs.
 insert into public.payments(type,ref_id,child_id,amount,status,method,due_date,description,concept_code)
 values('tournament',player,child,total/100.0,'pending','transferencia',null,'Torneo · '||t.title||' · '||case when expected_plan='two' then '2 pagos por transferencia' else 'Mensualidades por transferencia' end,'tournament') returning id into payment;
 -- The existing trigger sees the receipt just created and does not create another one at list price.
 update public.tournament_players set status='confirmed' where id=player;
 update public.enrollment_requests set tournament_details=tournament_details||jsonb_build_object('accepted',jsonb_build_object('player_id',player,'payment_id',payment,'by',actor_input,'at',now())) where id=request_uuid;
 return child;
end $function$
;
revoke all on function private.section_accept_travel_tournament_request(uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function private.section_accept_travel_tournament_request(uuid,uuid,text,integer,text) to service_role;

CREATE OR REPLACE FUNCTION private.section_assign_and_accept_campus_request(actor_input uuid, request_uuid uuid, selected_campus uuid, validated_amount numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; e uuid; before_count integer; after_count integer;
begin

 if validated_amount is null or validated_amount<0 or validated_amount>10000 or validated_amount<>round(validated_amount,2) then raise exception 'Revisa el importe validado';end if;
 select * into r from public.enrollment_requests where id=request_uuid for update;
 if not found or r.service<>'campus' then raise exception 'Solicitud no encontrada';end if;
 select enrollment_id into e from public.campus_request_links where request_id=request_uuid;
 if e is not null then return e;end if;
 if r.activity_id is not null and r.activity_id<>selected_campus then raise exception 'La solicitud pertenece a otra edición';end if;
 perform 1 from public.campuses where id=selected_campus and status='published' for update;
 if not found then raise exception 'Selecciona una edición abierta';end if;
 select count(*) into before_count from public.campus_enrollments where campus_id=selected_campus;
 if r.activity_id is null then update public.enrollment_requests set activity_id=selected_campus where id=request_uuid;end if;
 e=private.section_accept_campus_request(actor_input,request_uuid);
 select count(*) into after_count from public.campus_enrollments where campus_id=selected_campus;
 if after_count>before_count then
  update public.campus_enrollments set tshirt_size=nullif(r.campus_details->>'size',''),allergies=nullif(r.campus_details->>'allergies','') where id=e;
  update public.payments set amount=validated_amount,updated_at=now() where type='campus' and ref_id=e and status='pending';
 else
  if exists(select 1 from public.payments where type='campus' and ref_id=e and amount<>validated_amount) then raise exception 'Ya existe una inscripción con otro importe. Revisa su recibo sin duplicar el cargo';end if;
 end if;
 return e;
end $function$
;
revoke all on function private.section_assign_and_accept_campus_request(uuid,uuid,uuid,numeric) from public,anon,authenticated;
grant execute on function private.section_assign_and_accept_campus_request(uuid,uuid,uuid,numeric) to service_role;

CREATE OR REPLACE FUNCTION private.section_convert_enrollment_request(actor_input uuid, request_uuid uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; identity jsonb; child uuid; tutor uuid;
begin

 select * into strict r from public.enrollment_requests where id=request_uuid for update;
 if r.status='enrolled' and r.accepted_child_id is not null then return r.accepted_child_id; end if;
 if r.status not in ('new','contacted','interested') then raise exception 'Esta solicitud está cerrada. Revisa su ficha antes de continuar'; end if;
 perform pg_advisory_xact_lock(hashtextextended(lower(btrim(r.email)),46));
 identity:=private.section_enrollment_identity_context(actor_input,request_uuid);
 tutor:=(identity->>'guardian_id')::uuid;child:=(identity->>'child_id')::uuid;
 if tutor is null then insert into public.guardians(full_name,email,phone) values(r.guardian_name,lower(btrim(r.email)),r.phone) returning id into tutor; end if;
 if child is null then
  insert into public.children(full_name,birth_year,birth_date) values(r.child_name,extract(year from r.birth_date)::integer,r.birth_date) returning id into child;
  insert into public.child_guardians(child_id,guardian_id,relationship,is_primary) values(child,tutor,'Tutor',true);
 end if;
 update public.enrollment_requests set status='enrolled',accepted_child_id=child,last_contact_at=now() where id=request_uuid;
 return child;
end $function$
;
revoke all on function private.section_convert_enrollment_request(uuid,uuid) from public,anon,authenticated;
grant execute on function private.section_convert_enrollment_request(uuid,uuid) to service_role;

CREATE OR REPLACE FUNCTION private.section_enrollment_identity_context(actor_input uuid, request_uuid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; g public.guardians%rowtype; c public.children%rowtype; matches integer; gid uuid; cid uuid;
begin

 select * into strict r from public.enrollment_requests where id=request_uuid;
 if nullif(btrim(r.email),'') is null or r.birth_date is null or private.enrollment_name_key(r.child_name)='' then raise exception 'Completa correo, nombre y fecha de nacimiento antes de aceptar'; end if;
 select count(*),min(id::text)::uuid into matches,gid from public.guardians where lower(btrim(email))=lower(btrim(r.email));
 if matches>1 then raise exception 'Hay tutores duplicados con este correo. Revisa las fichas antes de aceptar'; end if;
 if gid is not null then
  select * into strict g from public.guardians where id=gid;
  if (private.enrollment_name_key(g.full_name)<>'' and private.enrollment_name_key(r.guardian_name)<>'' and private.enrollment_name_key(g.full_name)<>private.enrollment_name_key(r.guardian_name))
   or (private.enrollment_phone_key(g.phone)<>'' and private.enrollment_phone_key(r.phone)<>'' and private.enrollment_phone_key(g.phone)<>private.enrollment_phone_key(r.phone)) then
   raise exception 'El correo ya tiene tutor, pero el nombre o teléfono no coincide. Revisa la ficha del tutor antes de aceptar; no se ha creado otra';
  end if;
 elsif private.enrollment_phone_key(r.phone)<>'' and exists(select 1 from public.guardians x where private.enrollment_name_key(x.full_name)=private.enrollment_name_key(r.guardian_name) and private.enrollment_phone_key(x.phone)=private.enrollment_phone_key(r.phone)) then
  raise exception 'Ya hay un tutor con ese nombre y teléfono, pero otro correo. Revisa su ficha antes de aceptar';
 end if;
 cid:=coalesce(r.accepted_child_id,r.linked_child_id);
 if cid is not null then
  if not exists(select 1 from public.child_guardians where child_id=cid and guardian_id=gid) then raise exception 'Revisa el vínculo familiar antes de aceptar'; end if;
  select * into strict c from public.children where id=cid;
  if private.enrollment_name_key(c.full_name)<>private.enrollment_name_key(r.child_name) or c.birth_date is distinct from r.birth_date then raise exception 'El nombre o nacimiento no coincide con el jugador vinculado. Revisa su ficha'; end if;
 else
  select count(*),min(ch.id::text)::uuid into matches,cid from public.children ch join public.child_guardians cg on cg.child_id=ch.id
   where cg.guardian_id=gid and private.enrollment_name_key(ch.full_name)=private.enrollment_name_key(r.child_name) and ch.birth_date=r.birth_date;
  if matches>1 then raise exception 'Hay jugadores duplicados. Revisa la ficha antes de aceptar'; end if;
  if cid is not null then select * into strict c from public.children where id=cid;
  elsif exists(select 1 from public.children ch join public.child_guardians cg on cg.child_id=ch.id where cg.guardian_id=gid and private.enrollment_name_key(ch.full_name)=private.enrollment_name_key(r.child_name)) then
   raise exception 'Ya hay un jugador con ese nombre en la familia, pero su nacimiento falta o es distinto. Revisa la ficha antes de crear otra';
  elsif exists(select 1 from public.children ch where private.enrollment_name_key(ch.full_name)=private.enrollment_name_key(r.child_name) and ch.birth_date=r.birth_date) then
   raise exception 'Ya hay un jugador con ese nombre y nacimiento, pero otro vínculo familiar. Revisa la ficha antes de aceptar';
  end if;
 end if;
 if cid is not null and c.archived_at is not null then raise exception 'El jugador ya existe en el archivo. Revisa su ficha antes de aceptar'; end if;
 return jsonb_build_object('guardian_id',gid,'child_id',cid,'guardian_name',g.full_name,'guardian_phone',g.phone,'child_name',c.full_name,'birth_date',c.birth_date,
  'match',case when cid is not null then 'existing_player' when gid is not null then 'existing_guardian' else 'new_family' end);
end $function$
;
revoke all on function private.section_enrollment_identity_context(uuid,uuid) from public,anon,authenticated;
grant execute on function private.section_enrollment_identity_context(uuid,uuid) to service_role;

create or replace function public.accept_section_registration(actor_input uuid, kind_input text, request_input uuid, review_input jsonb)
returns uuid language plpgsql set search_path='' as $$
declare section_name text; ev public.event_registrations%rowtype; r public.enrollment_requests%rowtype;
 result_id uuid; amount numeric; deadline date; note text; selected text[]; original_amount numeric;
begin
 section_name:=case kind_input when 'campus' then 'campus' when 'event' then 'tournaments' when 'travel' then 'tournaments' end;
 if section_name is null or actor_input is null or not exists(
  select 1 from public.profiles p where p.id=actor_input and (p.role='admin' or
   (p.role='section_manager' and exists(select 1 from public.workers w where w.user_id=p.id and w.access_enabled and section_name=any(w.access_sections))))
 ) then raise exception 'No autorizado para aceptar solicitudes de esta sección'; end if;
 if review_input->>'reviewed' is distinct from 'true' then raise exception 'Revisa plaza, datos e importe antes de aceptar'; end if;
 amount:=(review_input->>'amount')::numeric;
 note:=btrim(coalesce(review_input->>'note',''));
 if amount is null or amount<0 or amount>10000 or amount<>round(amount,2) then raise exception 'Revisa el importe';end if;
 if length(note)>1500 then raise exception 'La nota es demasiado larga';end if;
 if kind_input='event' then
  select * into strict ev from public.event_registrations where id=request_input for update;
  if ev.status in ('awaiting_payment','proof_review','confirmed') then return ev.child_id;end if;
  if ev.status<>'requested' then raise exception 'La solicitud está cerrada';end if;
  if ev.quoted_amount is distinct from (review_input->>'expected_amount')::numeric then raise exception 'El importe ha cambiado. Recarga la solicitud';end if;
  if amount<=0 then raise exception 'El importe debe ser mayor que cero';end if;
  deadline:=(review_input->>'deadline')::date;
  if deadline is null or deadline<current_date then raise exception 'Revisa el plazo de transferencia';end if;
  select array_agg(value) into selected from jsonb_array_elements_text(review_input->'selections');
  if coalesce(cardinality(selected),0)<1 or not selected<@ev.tournaments or cardinality(selected)<>(select count(distinct x) from unnest(selected) x) then raise exception 'Revisa los torneos seleccionados';end if;
  if amount<>ev.quoted_amount and length(note)<5 then raise exception 'Explica el ajuste del importe, por ejemplo la equipación necesaria';end if;
  if not exists(select 1 from public.event_campaign_settings where id='christmas-2026' and length(btrim(bank_holder))>=3) then raise exception 'Falta configurar el titular de la transferencia';end if;
  update public.event_registrations set status='awaiting_payment',approved_amount=amount,approved_tournaments=selected,due_date=deadline,admin_note=note,
    details=details||jsonb_build_object('section_acceptance',jsonb_build_object('by',actor_input,'at',now(),'amount',amount,'note',note)),updated_at=now() where id=request_input;
  insert into public.event_registration_history(registration_id,actor_id,action,note) values(request_input,actor_input,'approve',note);
  insert into public.notifications(user_id,title,message,type,link_url) values(ev.user_id,'Tu plaza en torneos está aceptada','Revisa el importe y las instrucciones de pago. No necesitas otra aprobación.','info','/torneos/inscripcion');
  return ev.child_id;
 end if;
 select * into strict r from public.enrollment_requests where id=request_input for update;
 if r.service is distinct from (case kind_input when 'campus' then 'campus' else 'tournament' end) then raise exception 'La solicitud pertenece a otra sección';end if;
 if kind_input='campus' then
  if r.status='enrolled' and exists(select 1 from public.campus_request_links where request_id=request_input) then return r.accepted_child_id;end if;
  original_amount:=(r.campus_details->>'quoted_amount')::numeric;
  if original_amount is distinct from (review_input->>'expected_amount')::numeric then raise exception 'La solicitud ha cambiado. Recarga los datos';end if;
  if original_amount is distinct from amount and length(note)<5 then raise exception 'Explica el importe validado';end if;
  result_id:=private.section_assign_and_accept_campus_request(actor_input,request_input,(review_input->>'campus_id')::uuid,amount);
  update public.enrollment_requests set campus_details=coalesce(campus_details,'{}')||jsonb_build_object('section_acceptance',jsonb_build_object('by',actor_input,'at',now(),'amount',amount,'note',note)) where id=request_input;
  select child_id into result_id from public.campus_enrollments where id=result_id;
 else
  if amount*100 is distinct from (review_input->>'total_cents')::numeric then raise exception 'No se pueden cambiar las cuotas del plan desde esta aceptación';end if;
  result_id:=private.section_accept_travel_tournament_request(actor_input,request_input,review_input->>'version',(review_input->>'total_cents')::integer,review_input->>'plan');
 end if;
 return result_id;
end $$;
revoke all on function public.accept_section_registration(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.accept_section_registration(uuid,text,uuid,jsonb) to service_role;
comment on function public.accept_section_registration(uuid,text,uuid,jsonb) is 'Service-only final acceptance by the assigned section manager. Never confirms receipt of money.';
