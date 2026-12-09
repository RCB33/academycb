-- Contact choices belong to a single application. Only section staff may read the audit.
create table private.section_activity_contacts (
  kind text not null check (kind in ('campus','event','travel')),
  request_id uuid not null,
  submitted jsonb not null,
  on_file jsonb,
  contacts jsonb not null,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default now(),
  primary key(kind,request_id)
);
revoke all on private.section_activity_contacts from public, anon, authenticated;
grant select,insert on private.section_activity_contacts to service_role;

create function public.section_contact_context(actor_input uuid, kind_input text, request_input uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
  request public.enrollment_requests%rowtype;
  entry public.event_registrations%rowtype;
  tutor public.guardians%rowtype;
  saved private.section_activity_contacts%rowtype;
  submitted jsonb; official jsonb; result jsonb; owner_id uuid; linked uuid;
  candidate_ids uuid[]; matching_children uuid[]; bound boolean := false;
  section_name text := case kind_input when 'campus' then 'campus' when 'event' then 'tournaments' when 'travel' then 'tournaments' end;
begin
  if section_name is null or not exists (
    select 1 from public.profiles p where p.id=actor_input and (p.role='admin' or
      (p.role='section_manager' and exists(select 1 from public.workers w where w.user_id=p.id and w.access_enabled and section_name=any(w.access_sections))))
  ) then raise exception 'Sin permiso para gestionar esta sección'; end if;

  if kind_input='event' then
    select * into strict entry from public.event_registrations where id=request_input;
    submitted:=jsonb_build_object('name',entry.details->>'guardian_name','email',entry.details->>'email','phone',entry.details->>'phone');
    owner_id:=entry.user_id; linked:=entry.child_id;
  else
    select * into strict request from public.enrollment_requests where id=request_input and service=(case kind_input when 'campus' then 'campus' else 'tournament' end);
    submitted:=jsonb_build_object('name',request.guardian_name,'email',request.email,'phone',request.phone);
    owner_id:=request.submitted_by; linked:=request.linked_child_id;
  end if;
  select * into saved from private.section_activity_contacts where kind=kind_input and request_id=request_input;
  if found then return jsonb_build_object('submitted',saved.submitted,'official',saved.on_file,'saved',saved.contacts); end if;

  if owner_id is not null then
    select * into tutor from public.guardians where user_id=owner_id for share;
    bound:=tutor.id is not null;
  end if;
  if tutor.id is null then
    if linked is null and kind_input<>'event' and request.birth_date is not null then
      select array_agg(c.id) into matching_children from public.children c
        where c.birth_date=request.birth_date and private.enrollment_name_key(c.full_name)=private.enrollment_name_key(request.child_name);
      if cardinality(matching_children)=1 then linked:=matching_children[1]; end if;
    end if;
    -- A matching name AND phone is stronger evidence than a mistyped email
    -- that happens to belong to someone else. A known child bounds both searches.
    with candidates as (
      select g.id,
        lower(trim(g.email))=nullif(lower(trim(submitted->>'email')),'') as same_email,
        private.enrollment_name_key(submitted->>'name')<>'' and private.enrollment_phone_key(submitted->>'phone')<>''
          and private.enrollment_name_key(g.full_name)=private.enrollment_name_key(submitted->>'name')
          and private.enrollment_phone_key(g.phone)=private.enrollment_phone_key(submitted->>'phone') as same_pair
      from public.guardians g where linked is null or exists(select 1 from public.child_guardians cg where cg.child_id=linked and cg.guardian_id=g.id)
    ), ranked as (
      select id,dense_rank() over(order by coalesce(same_pair,false) desc,coalesce(same_email,false) desc) as priority
      from candidates where same_pair or same_email
    )
    select array_agg(id) into candidate_ids from ranked where priority=1;
    if candidate_ids is null and linked is not null then
      select coalesce(array_agg(guardian_id) filter(where is_primary),array_agg(guardian_id)) into candidate_ids
        from public.child_guardians where child_id=linked;
    end if;
    if cardinality(candidate_ids)>1 then raise exception 'Coinciden varias fichas de tutor. Administración debe comprobar a qué familia corresponde el jugador.'; end if;
    select * into tutor from public.guardians where id=candidate_ids[1] for share;
    if owner_id is not null and tutor.user_id is not null and owner_id<>tutor.user_id then
      raise exception 'La cuenta y el tutor pertenecen a familias distintas. Revisa el vínculo con administración.';
    end if;
    bound:=linked is not null or owner_id is not null;
  end if;
  if tutor.id is not null then official:=jsonb_build_object('name',tutor.full_name,'email',tutor.email,'phone',tutor.phone); end if;
  result:=jsonb_build_object('submitted',submitted,'official',official,'bound',bound,
    'differences',array_remove(array[
      case when official is not null and private.enrollment_name_key(tutor.full_name) is distinct from private.enrollment_name_key(submitted->>'name') then 'nombre' end,
      case when official is not null and lower(trim(tutor.email)) is distinct from lower(trim(submitted->>'email')) then 'correo' end,
      case when official is not null and private.enrollment_phone_key(tutor.phone) is distinct from private.enrollment_phone_key(submitted->>'phone') then 'teléfono' end
    ],null));
  return result || jsonb_build_object('revision',md5(result::text||coalesce(tutor.id::text,'')));
end $$;

create function public.accept_section_with_contacts(actor_input uuid,kind_input text,request_input uuid,review_input jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  ctx jsonb; contacts jsonb:=review_input->'contacts'; canonical jsonb; child uuid;
  status_before text; receipt_kind text; source text; phone text; mail text;
begin
  -- Serialize retries with the old and new approval screens.
  if kind_input='event' then select status into strict status_before from public.event_registrations where id=request_input for update;
  else select status into strict status_before from public.enrollment_requests where id=request_input for update; end if;
  ctx:=public.section_contact_context(actor_input,kind_input,request_input);
  if ctx ? 'saved' or status_before in ('enrolled','awaiting_payment','proof_review','confirmed') then
    child:=public.accept_section_registration(actor_input,kind_input,request_input,review_input);
    return jsonb_build_object('child',child,'already_accepted',true);
  end if;
  if contacts->>'revision' is distinct from ctx->>'revision' then raise exception 'Los datos han cambiado. Recarga la solicitud y vuelve a revisarlos.'; end if;
  if contacts->>'confirmed' is distinct from 'true' or coalesce(length(trim(contacts->>'name')),0) not between 2 and 150 then raise exception 'Confirma el tutor y los contactos de esta actividad.'; end if;
  foreach mail in array array[contacts->>'email',nullif(contacts->>'email2','')] loop
    if mail is not null and (mail !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(mail)>254) then raise exception 'Revisa los correos de contacto.'; end if;
  end loop;
  if nullif(contacts->>'email','') is null then raise exception 'Indica el correo para la confirmación.'; end if;
  foreach phone in array array[contacts->>'phone',nullif(contacts->>'phone2','')] loop
    if phone is not null and (phone !~ '^\+?[0-9 ()-]+$' or length(regexp_replace(phone,'[^0-9]','','g')) not between 6 and 15) then raise exception 'Revisa los teléfonos de contacto.'; end if;
  end loop;
  if nullif(contacts->>'phone','') is null then raise exception 'Indica un teléfono de contacto.'; end if;
  canonical:=nullif(ctx->'official','null'::jsonb);
  if contacts->>'otherFamily'='true' then
    if (ctx->>'bound')::boolean or kind_input='event' or canonical is null or lower(contacts->>'email')=lower(canonical->>'email') then raise exception 'Comprueba el vínculo familiar y el correo de esta familia.'; end if;
    canonical:=null;
  end if;
  if kind_input<>'event' then
    canonical:=coalesce(canonical,contacts);
    update public.enrollment_requests set guardian_name=canonical->>'name',email=lower(trim(canonical->>'email')),phone=coalesce(canonical->>'phone','')
    where id=request_input;
  end if;
  insert into private.section_activity_contacts(kind,request_id,submitted,on_file,contacts,reviewed_by)
    values(kind_input,request_input,ctx->'submitted',ctx->'official',contacts-'revision'-'confirmed',actor_input);

  child:=public.accept_section_registration(actor_input,kind_input,request_input,review_input);
  source:=case when kind_input='event' then 'event' else 'enrollment' end;
  receipt_kind:=case when kind_input='event' then 'awaiting_payment' else 'reviewed' end;
  -- Set the operational recipient before the transaction publishes the outbox entry.
  insert into public.registration_email_outbox(source_type,source_id,event_kind,recipient)
    values(source,request_input,receipt_kind,lower(contacts->>'email'))
    on conflict(source_type,source_id,event_kind) do update set recipient=excluded.recipient
    where registration_email_outbox.status='pending' and registration_email_outbox.attempts=0;
  return jsonb_build_object('child',child,'already_accepted',false);
end $$;
revoke all on function public.section_contact_context(uuid,text,uuid),public.accept_section_with_contacts(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.section_contact_context(uuid,text,uuid),public.accept_section_with_contacts(uuid,text,uuid,jsonb) to service_role;

CREATE OR REPLACE FUNCTION private.section_accept_campus_request(actor_input uuid, request_uuid uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; c uuid; e uuid; matches integer; campus_status text; operational jsonb;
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
   select contacts into operational from private.section_activity_contacts where kind='campus' and request_id=request_uuid;
   insert into public.campus_enrollments(campus_id,child_id,status,emergency_contact,emergency_phone,notes) values(r.activity_id,c,'pending_payment',coalesce(operational->>'name',r.guardian_name),coalesce(operational->>'phone',r.phone),r.notes) returning id into e;
 end if;
 insert into public.campus_request_links(request_id,enrollment_id,accepted_by) values(request_uuid,e,actor_input);
 return e;
end $function$
;
revoke all on function private.section_accept_campus_request(uuid,uuid) from public,anon,authenticated;
grant execute on function private.section_accept_campus_request(uuid,uuid) to service_role;


create or replace function public.claim_registration_email(message_id uuid)
returns setof public.registration_email_outbox language plpgsql set search_path='' as $$
declare target public.registration_email_outbox;
begin
  select * into target from public.registration_email_outbox where id=message_id for update skip locked;
  if not found or target.status='sent' or target.attempts>=5 then return; end if;
  if target.event_kind='received' and exists(
    select 1 from private.section_activity_contacts c where c.request_id=target.source_id
      and (case when c.kind='event' then 'event' else 'enrollment' end)=target.source_type
      and lower(target.recipient)<>lower(c.contacts->>'email')
  ) then return; end if;
  -- Resend retains idempotency keys for 24h. Never blindly retry beyond that window.
  if target.first_attempted_at<now()-interval '23 hours' then return; end if;
  if target.attempted_at>now()-interval '5 minutes' then return; end if;
  -- Serialize sends per address, including simultaneous submissions.
  perform pg_advisory_xact_lock(hashtextextended(target.recipient,7183));
  if (select count(*) from public.registration_email_outbox
      where recipient=target.recipient and attempted_at>now()-interval '1 hour')>=3 then return; end if;
  return query update public.registration_email_outbox
    set status='sending',attempts=attempts+1,attempted_at=now(),first_attempted_at=coalesce(first_attempted_at,now()),last_error=null
    where id=message_id returning *;
end $$;
revoke all on function public.claim_registration_email(uuid) from public,anon,authenticated;
grant execute on function public.claim_registration_email(uuid) to service_role;
