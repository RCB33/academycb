-- Operational edits belong to the registration. Signed declarations, family access
-- and receipts are governed by their own workflows.
create function public.edit_campus_registration(actor_input uuid, request_input uuid, revision_input int,
  enrolled_input boolean, changes jsonb)
returns text language plpgsql security invoker set search_path='' as $$
declare
  r public.enrollment_requests%rowtype;
  entry public.campus_enrollments%rowtype;
  edition public.campuses%rowtype;
  details jsonb;
  history jsonb;
  program jsonb;
  selected jsonb;
  price numeric;
  k text;
  birth date;
  has_link boolean;
  target uuid;
begin
  if not exists (select 1 from public.profiles p where p.id=actor_input and (p.role='admin' or
    (p.role='section_manager' and exists (select 1 from public.workers w where w.user_id=p.id and w.access_enabled and 'campus'=any(w.access_sections))))) then return 'denied'; end if;
  select * into r from public.enrollment_requests where id=request_input and service='campus' for update;
  if not found or r.status not in ('new','contacted','interested','enrolled') then return 'closed'; end if;
  select e.* into entry from public.campus_request_links l join public.campus_enrollments e on e.id=l.enrollment_id
    where l.request_id=request_input for update of e;
  has_link:=entry.id is not null;
  if enrolled_input is distinct from (has_link or r.status='enrolled') then return 'stale'; end if;
  if enrolled_input and (not has_link or entry.status='cancelled') then return 'closed'; end if;
  details:=coalesce(nullif(r.campus_details,'null'::jsonb),'{}'::jsonb);
  history:=coalesce(details->'week_changes','[]'::jsonb);
  if jsonb_array_length(history) is distinct from revision_input then return 'stale'; end if;
  if jsonb_typeof(changes) is distinct from 'object' or changes='{}' or octet_length(changes::text)>16000 then return 'invalid'; end if;
  for k in select jsonb_object_keys(changes) loop
    if k not in ('child_name','birth_date','guardian_name','email','phone','team','role','preferences','size','allergies','reason','expectations',
      'sibling','sibling_name','payment_choice','weeks','campus_id','offer_version','emergency_contact','emergency_phone') then return 'invalid'; end if;
    if k not in ('sibling','weeks') and (jsonb_typeof(changes->k)<>'string' or length(changes->>k)>1000) then return 'invalid'; end if;
  end loop;
  if (enrolled_input or r.linked_child_id is not null) and changes ?| array['child_name','birth_date'] then return 'identity'; end if;
  if (enrolled_input or r.submitted_by is not null or r.linked_child_id is not null) and changes ?| array['guardian_name','email','phone'] then return 'identity'; end if;
  if enrolled_input and changes ? 'campus_id' then return 'identity'; end if;
  if not enrolled_input and changes ?| array['emergency_contact','emergency_phone'] then return 'invalid'; end if;
  if changes ? 'birth_date' then birth:=(changes->>'birth_date')::date; else birth:=r.birth_date; end if;
  if (changes ? 'child_name' and length(trim(changes->>'child_name')) not between 2 and 120)
    or (changes ? 'guardian_name' and length(trim(changes->>'guardian_name')) not between 2 and 120)
    or (changes ? 'email' and (changes->>'email' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(changes->>'email')>200))
    or (changes ? 'phone' and changes->>'phone' !~ '^\+?[0-9 ()-]{9,20}$')
    or (changes ? 'emergency_phone' and changes->>'emergency_phone' !~ '^\+?[0-9 ()-]{9,20}$')
    or (changes ? 'emergency_contact' and length(trim(changes->>'emergency_contact')) not between 2 and 150)
    or (changes ? 'role' and changes->>'role' not in ('Jugador de campo','Portero'))
    or (changes ? 'payment_choice' and changes->>'payment_choice' not in ('cash','transfer'))
    or (changes ? 'sibling' and jsonb_typeof(changes->'sibling')<>'boolean')
    or (changes ? 'size' and length(changes->>'size')>40) then return 'invalid'; end if;
  details:=details || (changes-array['campus_id','offer_version','weeks','emergency_contact','emergency_phone']);
  if changes ?| array['sibling','sibling_name'] and (details->>'sibling')::boolean and nullif(trim(details->>'sibling_name'),'') is null then return 'invalid'; end if;
  target:=coalesce((changes->>'campus_id')::uuid,r.activity_id);
  select * into edition from public.campuses where id=target;
  if changes ? 'campus_id' then
    if edition.status is distinct from 'published' or not (changes ? 'weeks') then return 'edition'; end if;
    if edition.updated_at is distinct from (changes->>'offer_version')::timestamptz then return 'stale'; end if;
    if exists(select 1 from public.enrollment_requests other where other.id<>r.id and other.service='campus' and other.activity_id=target and other.status<>'lost'
       and ((r.linked_child_id is not null and r.linked_child_id=other.linked_child_id) or (lower(other.email)=lower(coalesce(changes->>'email',r.email)) and other.birth_date=birth and private.enrollment_name_key(other.child_name)=private.enrollment_name_key(coalesce(changes->>'child_name',r.child_name))))) then return 'duplicate'; end if;
    details:=details||jsonb_build_object('program_snapshot',edition.public_program,'schedule',edition.schedule,'location',edition.location,'offer_version',edition.updated_at);
  end if;
  program:=coalesce(details->'program_snapshot',edition.public_program);
  if changes ?| array['birth_date','campus_id'] and (birth>current_date or extract(year from birth)<coalesce((program->>'birth_from')::int,1900) or extract(year from birth)>coalesce((program->>'birth_to')::int,2100)) then return 'birth'; end if;
  if changes ? 'weeks' then
    if jsonb_typeof(changes->'weeks')<>'array' or jsonb_typeof(program->'weeks') is distinct from 'array' then return 'edition'; end if;
    select jsonb_agg(w->>'id' order by n),sum((w->>'price')::numeric) into selected,price
      from jsonb_array_elements(program->'weeks') with ordinality as options(w,n)
      where changes->'weeks' ? (w->>'id');
    if selected is null or jsonb_array_length(selected)<>jsonb_array_length(changes->'weeks') then return 'invalid'; end if;
    if jsonb_array_length(selected)=jsonb_array_length(program->'weeks') then price:=(program->>'pack_price')::numeric; end if;
    if price is null or price<0 then return 'edition'; end if;
    details:=details||jsonb_build_object('weeks',selected,'program_snapshot',program,'quoted_amount',price);
  end if;
  if changes ?| array['size','weeks'] and jsonb_array_length(details->'weeks')=jsonb_array_length(program->'weeks')
    and nullif(trim(details->>'size'),'') is null then return 'size'; end if;
  history:=history || jsonb_build_array(jsonb_build_object('by',actor_input,'at',now(),'fields',(select jsonb_agg(key order by key) from jsonb_object_keys(changes) key)));
  update public.enrollment_requests set campus_details=details||jsonb_build_object('week_changes',history),
    activity_id=target, activity_name=case when changes ? 'campus_id' then edition.name else r.activity_name end,
    child_name=coalesce(changes->>'child_name',r.child_name),birth_date=birth,
    guardian_name=coalesce(changes->>'guardian_name',r.guardian_name),email=coalesce(lower(trim(changes->>'email')),r.email),phone=coalesce(changes->>'phone',r.phone)
    where id=request_input;
  if has_link then
    update public.campus_enrollments set tshirt_size=coalesce(changes->>'size',tshirt_size),allergies=coalesce(changes->>'allergies',allergies),
      emergency_contact=coalesce(changes->>'emergency_contact',emergency_contact), emergency_phone=coalesce(changes->>'emergency_phone',emergency_phone)
      where id=entry.id and changes ?| array['size','allergies','emergency_contact','emergency_phone'];
  end if;
  return 'saved';
end $$;
revoke all on function public.edit_campus_registration(uuid,uuid,int,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.edit_campus_registration(uuid,uuid,int,boolean,jsonb) to service_role;

-- Merge under the row lock so onboarding cannot overwrite a concurrent Campus edit.
create function public.set_campus_onboarding(request_input uuid, access_input text) returns void language sql
security invoker set search_path='' as $$
  update public.enrollment_requests set campus_details=jsonb_set(coalesce(campus_details,'{}'),'{onboarding}',jsonb_build_object('access',access_input))
  where id=request_input and service='campus' and status='enrolled'
$$;
revoke all on function public.set_campus_onboarding(uuid,text) from public,anon,authenticated;
grant execute on function public.set_campus_onboarding(uuid,text) to service_role;

create or replace function public.section_contact_context(actor_input uuid, kind_input text, request_input uuid)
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
    -- Staff without a guardian record sometimes submit the public form on behalf of a family.
    -- Keep the actual submitter for provenance, but do not use them as the family identity.
    if kind_input='campus' and linked is null and owner_id is not null
      and exists(select 1 from public.profiles p where p.id=owner_id and p.role in ('admin','section_manager'))
      and not exists(select 1 from public.guardians g where g.user_id=owner_id) then owner_id:=null; end if;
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


create or replace function public.review_worker_campus_request(actor_input uuid,request_input uuid,status_input text,group_input text,note_input text,documents_input boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare request_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=actor_input and (
   p.role='admin' or (p.role='section_manager' and exists(select 1 from public.workers w where w.user_id=actor_input and w.access_enabled and 'campus'=any(w.access_sections)))
 )) or exists(select 1 from public.workers w where w.user_id=actor_input and w.access_enabled is not true)
 then raise exception 'No tienes permiso para validar solicitudes de Campus.'; end if;
 if status_input is null or status_input not in ('pending','validated','declined') or group_input is null or length(group_input)>100 or note_input is null or length(note_input)>1500 or documents_input is null
 then raise exception 'Revisa los datos de validación.'; end if;
 select status into request_status from public.enrollment_requests where id=request_input and service='campus' for update;
 if not found then raise exception 'Solicitud de Campus no disponible.'; end if;
 if request_status='lost' or exists(select 1 from public.campus_request_links l join public.campus_enrollments e on e.id=l.enrollment_id where l.request_id=request_input and e.status='cancelled')
 then raise exception 'Esta solicitud ya está cerrada. Revisa su estado con administración.'; end if;
 if request_status='enrolled' or exists(select 1 from public.campus_request_links where request_id=request_input) then
   -- Keep the decision and review evidence. Only group and staff notes are operational.
   insert into public.campus_request_reviews(request_id,status,group_name,note,updated_by,updated_at)
   values(request_input,'validated',btrim(group_input),btrim(note_input),actor_input,now())
   on conflict(request_id) do update set group_name=excluded.group_name,note=excluded.note,updated_by=excluded.updated_by,updated_at=now();
   return;
 end if;
 insert into public.campus_request_reviews(request_id,status,group_name,note,documents_checked,updated_by,updated_at)
 values(request_input,status_input,btrim(group_input),btrim(note_input),documents_input,actor_input,now())
 on conflict(request_id) do update set status=excluded.status,group_name=excluded.group_name,note=excluded.note,documents_checked=excluded.documents_checked,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
end; $$;
