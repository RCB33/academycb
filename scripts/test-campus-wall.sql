-- Run inside BEGIN/ROLLBACK with fictional users. No storage or email calls.
do $$
declare
  actor uuid := gen_random_uuid();
  other_worker uuid := gen_random_uuid();
  post_id uuid := gen_random_uuid();
  other_post uuid := gen_random_uuid();
  test_id uuid := gen_random_uuid();
  affected integer;
begin
  insert into auth.users(id,email,raw_user_meta_data)
  select id,'qa-wall-'||id||'@example.invalid','{"full_name":"QA campus"}'::jsonb
  from unnest(array[actor,other_worker]) id;
  update public.profiles set role='section_manager' where id in (actor,other_worker);
  insert into public.workers(user_id,full_name,access_enabled,access_sections)
  values(actor,'QA Campus',true,array['campus']),(other_worker,'QA Torneos',true,array['tournaments']);
  perform set_config('request.jwt.claim.sub',actor::text,true);
  execute 'set local role authenticated';
  insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility)
    values(post_id,actor,'QA Campus',actor||'/campus/'||post_id||'.webp','image','published','community');
  begin
    insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility)
      values(test_id,actor,'Wrong file',other_worker||'/campus/'||test_id||'.webp','image','published','community');
    raise exception 'Wrong file permitted';
  exception when others then if sqlerrm='Wrong file permitted' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',other_worker::text,true);
  begin
    insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility)
      values(other_post,other_worker,'Only tournaments',other_worker||'/campus/'||other_post||'.webp','image','published','community');
    raise exception 'Other section permitted';
  exception when others then if sqlerrm='Other section permitted' then raise; end if; end;
  execute 'reset role';
  update public.workers set access_sections=array['campus'] where user_id=other_worker;
  execute 'set local role authenticated';
  insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility)
    values(other_post,other_worker,'QA Campus',other_worker||'/campus/'||other_post||'.webp','image','published','community');
  delete from public.community_posts where id=post_id;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Deleted another author'; end if;
  delete from public.community_posts where id=other_post;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Own deletion failed'; end if;
  execute 'reset role';
  update public.workers set access_enabled=false where user_id=other_worker;
  execute 'set local role authenticated';
  if private.can_publish_campus_photo() then raise exception 'Revocation failed'; end if;
  execute 'reset role';
  if not exists(select 1 from public.community_posts where id=post_id) then raise exception 'Original post lost'; end if;
end $$;
