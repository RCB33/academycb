create function public.edit_pending_campus_weeks(actor_input uuid, request_input uuid, weeks_input text[], size_input text, revision_input int)
returns text language plpgsql security invoker set search_path='' as $$
declare
  r public.enrollment_requests%rowtype;
  program jsonb;
  history jsonb;
  selected jsonb;
  labels text;
  price numeric;
  size_value text := btrim(coalesce(size_input,''));
begin
  if not exists (select 1 from public.profiles p where p.id=actor_input and (p.role='admin' or
    (p.role='section_manager' and exists (select 1 from public.workers w where w.user_id=p.id and w.access_enabled and 'campus'=any(w.access_sections))))) then return 'denied'; end if;
  select * into r from public.enrollment_requests where id=request_input and service='campus' for update;
  if not found or r.status not in ('new','contacted','interested') or r.accepted_child_id is not null or
     exists(select 1 from public.campus_request_links where request_id=request_input) then return 'closed'; end if;
  history:=coalesce(r.campus_details->'week_changes','[]'::jsonb);
  if jsonb_array_length(history) is distinct from revision_input then return 'stale'; end if;
  program:=r.campus_details->'program_snapshot';
  if program is null then select public_program into program from public.campuses where id=r.activity_id; end if;
  if jsonb_typeof(program->'weeks') is distinct from 'array' or jsonb_typeof(program->'pack_price') is distinct from 'number' then return 'no_program'; end if;
  if cardinality(weeks_input) is null or cardinality(weeks_input) not between 1 and 3 or length(size_value)>40 then return 'invalid'; end if;
  select jsonb_agg(w->>'id' order by n),sum((w->>'price')::numeric),string_agg(w->>'label',' · ' order by n)
    into selected,price,labels from jsonb_array_elements(program->'weeks') with ordinality as options(w,n)
    where w->>'id'=any(weeks_input);
  if selected is null or jsonb_array_length(selected)<>cardinality(weeks_input) then return 'invalid'; end if;
  if jsonb_array_length(selected)=jsonb_array_length(program->'weeks') then
    if size_value='' then return 'size'; end if;
    price:=(program->>'pack_price')::numeric;
  end if;
  if price is null or price<0 then return 'no_program'; end if;
  history:=history || jsonb_build_array(jsonb_build_object('by',actor_input,'at',now(),'previous_weeks',r.campus_details->'weeks',
    'previous_quote',r.campus_details->'quoted_amount','previous_size',r.campus_details->'size','weeks',selected,'amount',price,'size',size_value));
  update public.enrollment_requests set campus_details=coalesce(campus_details,'{}')||jsonb_build_object('weeks',selected,
    'size',size_value,'quoted_amount',price,'program_snapshot',program,'week_changes',history),
    notes=concat_ws(E'\n',format('Revisión de semanas (%s): %s · Tarifa base: %s €',current_date,labels,price),notes)
    where id=request_input;
  return 'saved';
end $$;

-- Recheck the revision while holding the same request lock used by acceptance,
-- including when two different weeks happen to cost the same.
create function public.accept_campus_week_revision(actor_input uuid, request_input uuid, review_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.enrollment_requests%rowtype;
begin
  select * into strict r from public.enrollment_requests where id=request_input and service='campus' for update;
  if r.status<>'enrolled' and coalesce(jsonb_array_length(r.campus_details->'week_changes'),0)<>coalesce((review_input->>'week_revision')::int,0)
    then raise exception 'Las semanas han cambiado. Recarga la solicitud antes de aceptarla.'; end if;
  return public.accept_section_with_contacts(actor_input,'campus',request_input,review_input);
end $$;

revoke all on function public.edit_pending_campus_weeks(uuid,uuid,text[],text,int),public.accept_campus_week_revision(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.edit_pending_campus_weeks(uuid,uuid,text[],text,int),public.accept_campus_week_revision(uuid,uuid,jsonb) to service_role;
