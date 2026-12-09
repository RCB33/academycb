-- A Campus manager can reconcile an open request with an existing tutor.
-- The canonical family contact is only changed through the guardian editor.
create function public.correct_campus_request_phone(
  actor_input uuid, request_input uuid, expected_phone_input text, confirmed_phone_input text
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  req public.enrollment_requests%rowtype;
  tutor public.guardians%rowtype;
  confirmed text := btrim(confirmed_phone_input);
begin
  if not exists (
    select 1 from public.profiles p where p.id = actor_input and
    (p.role = 'admin' or (p.role = 'section_manager' and exists (
      select 1 from public.workers w where w.user_id = p.id and w.access_enabled and 'campus' = any(w.access_sections)
    )))
  ) then return 'denied'; end if;

  if confirmed is null or confirmed !~ '^\+?[0-9 ()-]{9,20}$'
     or length(regexp_replace(confirmed, '[^0-9]', '', 'g')) not between 9 and 15 then
    return 'invalid';
  end if;
  select * into req from public.enrollment_requests where id = request_input and service = 'campus' for update;
  if not found or req.status not in ('new','contacted','interested')
     or exists (select 1 from public.campus_request_links where request_id = request_input) then
    return 'closed';
  end if;
  if req.phone is distinct from expected_phone_input then return 'stale'; end if;

  begin
    select * into strict tutor from public.guardians
    where lower(btrim(email)) = lower(btrim(req.email)) for share;
  exception when no_data_found or too_many_rows then return 'review_identity';
  end;
  if private.enrollment_name_key(tutor.full_name) = ''
     or private.enrollment_name_key(req.guardian_name) is distinct from private.enrollment_name_key(tutor.full_name) then
    return 'review_identity';
  end if;
  if private.enrollment_phone_key(tutor.phone) is distinct from private.enrollment_phone_key(confirmed) then
    return 'review_guardian_phone';
  end if;
  if private.enrollment_phone_key(req.phone) = private.enrollment_phone_key(confirmed) then return 'matched'; end if;

  update public.enrollment_requests set phone = confirmed,
    campus_details = case when campus_details is not null then campus_details || jsonb_build_object(
      'phone', confirmed, 'phone_review', jsonb_build_object('by', actor_input, 'at', now())
    ) end
  where id = req.id;
  return 'matched';
end $$;

revoke all on function public.correct_campus_request_phone(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.correct_campus_request_phone(uuid,uuid,text,text) to service_role;
