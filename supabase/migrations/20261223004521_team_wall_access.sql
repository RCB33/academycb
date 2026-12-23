-- Keep the existing per-author /campus/ object paths for all team photos.
-- The insert policy and consent trigger already check this same helper.
create or replace function private.can_publish_campus_photo()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_role(array['section_manager']) and exists (
    select 1 from public.workers w
    where w.user_id = auth.uid() and w.access_enabled
      and w.access_sections && array['academy','campus','tournaments']::text[]
  );
$$;
revoke all on function private.can_publish_campus_photo() from public, anon;
grant execute on function private.can_publish_campus_photo() to authenticated;

-- The storage read policy follows the visibility of the parent post.
-- No moderation, interaction, or extra delete rights.
create policy community_posts_team_read on public.community_posts for select to authenticated
using (status = 'published' and visibility = 'community'
       and (select private.can_publish_campus_photo()));
