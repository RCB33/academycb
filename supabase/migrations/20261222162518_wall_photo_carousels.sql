-- Legacy posts use media_path alone. Album paths are derived from the author and post id.
alter table public.community_posts add column photo_count smallint
  constraint community_album_shape check (
    photo_count is null or (
      photo_count between 2 and 10
      and media_type is not distinct from 'image'
      and media_path is not null
      and media_path in (author_user_id::text || '/' || id::text || '.webp',
                         author_user_id::text || '/campus/' || id::text || '.webp')
    )
  );

-- The same community post and its row policies govern every slide, including
-- when consent is withdrawn and the post is removed from the feed.
alter policy community_wall_read_allowed on storage.objects to authenticated using (
  bucket_id = 'community-wall' and (
    public.is_admin()
    or (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1 from public.community_posts post
      where post.visibility = 'community' and post.status = 'published'
      and (
        post.media_path = storage.objects.name
        or (post.photo_count is not null and exists (
          select 1 from generate_series(2, post.photo_count) as slide(n)
          where storage.objects.name = post.media_path || '.' || slide.n || '.webp'
        ))
      )
    )
  )
);
