-- Official Campus images use a per-author namespace and a post-specific object.
create function private.can_publish_campus_photo()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_role(array['section_manager']) and exists (
    select 1 from public.workers w
    where w.user_id = auth.uid() and w.access_enabled and 'campus' = any(w.access_sections)
  );
$$;
revoke all on function private.can_publish_campus_photo() from public, anon;
grant execute on function private.can_publish_campus_photo() to authenticated;

create policy community_posts_campus_insert on public.community_posts for insert to authenticated
with check (
  (select private.can_publish_campus_photo())
  and author_user_id = (select auth.uid()) and child_id is null
  and status = 'published' and visibility = 'community' and media_type = 'image'
  and media_path = author_user_id::text || '/campus/' || id::text || '.webp'
);

create or replace function private.require_wall_media_consent() returns trigger
language plpgsql security definer set search_path='' as $$
declare allowed boolean;
begin
 if new.media_path is not null and new.status='published' then
  if new.child_id is null and new.author_user_id=auth.uid() then
    if public.has_role(array['admin']::text[]) then return new; end if;
    if tg_op='INSERT' and new.visibility='community' and new.media_type='image'
      and new.media_path = new.author_user_id::text || '/campus/' || new.id::text || '.webp'
      and private.can_publish_campus_photo() then return new; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('image-consent:'||new.author_user_id::text||':'||new.child_id::text,0));
  select s.consent_options->>'portal_internal'='true' into allowed
  from public.signatures s join public.guardians g on g.id=s.guardian_id
  where g.user_id=new.author_user_id and s.child_id=new.child_id
   and s.document_type='Autorización de imagen y vídeo'
  order by s.signed_at desc,s.id desc limit 1;
  if allowed is distinct from true then raise exception 'Revisa el permiso de imagen de este jugador antes de publicar.';end if;
 end if;
 return new;
end $$;
revoke all on function private.require_wall_media_consent() from public,anon,authenticated;
