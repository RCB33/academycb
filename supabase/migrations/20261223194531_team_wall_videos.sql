-- One video per official post. Keep existing photo, family, read and delete rules.
alter table public.community_posts add column video_authorized boolean;

create policy community_posts_team_video_insert on public.community_posts for insert to authenticated
with check (
  (select private.can_publish_campus_photo())
  and author_user_id = (select auth.uid()) and child_id is null
  and status = 'published' and visibility = 'community' and media_type = 'video'
  and video_authorized is true and photo_count is null
  and media_path in (author_user_id::text || '/campus/' || id::text || '.mp4',
                     author_user_id::text || '/campus/' || id::text || '.mov',
                     author_user_id::text || '/campus/' || id::text || '.webm')
);

create or replace function private.require_wall_media_consent() returns trigger
language plpgsql security definer set search_path='' as $$
declare allowed boolean;
begin
 if new.media_path is not null and new.status='published' then
  if new.child_id is null and new.author_user_id=auth.uid() then
    if tg_op='INSERT' and new.media_type='video' then
      if new.video_authorized is not true then raise exception 'Confirma la autorización de imagen y vídeo.'; end if;
      if new.visibility='community' and private.can_publish_campus_photo()
        and new.media_path in (new.author_user_id::text || '/campus/' || new.id::text || '.mp4',
                               new.author_user_id::text || '/campus/' || new.id::text || '.mov',
                               new.author_user_id::text || '/campus/' || new.id::text || '.webm')
        then return new; end if;
    end if;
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
