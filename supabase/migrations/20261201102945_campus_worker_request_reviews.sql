-- Operational review only; never invokes enrollment/payment/email triggers.
create table public.campus_request_reviews (
 request_id uuid primary key references public.enrollment_requests(id) on delete cascade,
 status text not null check(status in ('pending','validated','declined')),
 group_name text not null default '' check(length(group_name)<=100),
 note text not null default '' check(length(note)<=1500),
 documents_checked boolean not null default false,
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
create index campus_request_reviews_updated_by_idx on public.campus_request_reviews(updated_by);
alter table public.campus_request_reviews enable row level security;
revoke all on public.campus_request_reviews from anon, authenticated;
grant select on public.campus_request_reviews to authenticated;
grant all on public.campus_request_reviews to service_role;
create policy campus_reviews_admin_read on public.campus_request_reviews for select to authenticated using ((select public.is_admin()));

create function public.review_worker_campus_request(actor_input uuid,request_input uuid,status_input text,group_input text,note_input text,documents_input boolean)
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
 if request_status in ('enrolled','lost') or exists(select 1 from public.campus_request_links where request_id=request_input)
 then raise exception 'Esta solicitud ya está cerrada. Revisa su estado con administración.'; end if;
 insert into public.campus_request_reviews(request_id,status,group_name,note,documents_checked,updated_by,updated_at)
 values(request_input,status_input,btrim(group_input),btrim(note_input),documents_input,actor_input,now())
 on conflict(request_id) do update set status=excluded.status,group_name=excluded.group_name,note=excluded.note,documents_checked=excluded.documents_checked,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
end; $$;
revoke all on function public.review_worker_campus_request(uuid,uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.review_worker_campus_request(uuid,uuid,text,text,text,boolean) to service_role;
