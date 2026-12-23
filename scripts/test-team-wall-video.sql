-- Fictional accounts, no physical objects. Run inside BEGIN ... ROLLBACK.
do $$
declare
  actor uuid := gen_random_uuid();
  viewer uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  post_id uuid;
  ext text;
  affected integer;
begin
  insert into auth.users(id,email,raw_user_meta_data)
  select id,'qa-video-'||id||'@example.invalid','{"full_name":"QA Video"}'::jsonb
  from unnest(array[actor,viewer,admin_id]) id;
  update public.profiles set role='section_manager' where id in (actor,viewer);
  update public.profiles set role='admin' where id=admin_id;
  insert into public.workers(user_id,full_name,access_enabled,access_sections)
    values(actor,'QA Team',true,array['campus']),(viewer,'QA Team B',true,array['tournaments']);
  execute 'set local role authenticated';
  foreach ext in array array['mp4','mov','webm'] loop
    post_id := gen_random_uuid();
    perform set_config('request.jwt.claim.sub',actor::text,true);
    insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility,video_authorized)
      values(post_id,actor,'QA video',actor||'/campus/'||post_id||'.'||ext,'video','published','community',true);
    perform set_config('request.jwt.claim.sub',viewer::text,true);
    if not exists(select 1 from public.community_posts where id=post_id and media_type='video') then raise exception 'Missing team video'; end if;
    delete from public.community_posts where id=post_id;
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'Other author deletion'; end if;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    delete from public.community_posts where id=post_id;
    get diagnostics affected=row_count;
    if affected<>1 then raise exception 'Owner deletion denied'; end if;
  end loop;
  begin
    insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility)
      values(post_id,actor,'No authorization',actor||'/campus/'||post_id||'.mp4','video','published','community');
    raise exception 'Missing confirmation accepted';
  exception when raise_exception then if sqlerrm not like 'Confirma la autorización%' then raise; end if; end;
  begin
    insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility,video_authorized)
      values(post_id,actor,'Wrong path',viewer||'/campus/'||post_id||'.mp4','video','published','community',true);
    raise exception 'Wrong path accepted';
  exception when raise_exception then if sqlerrm not like 'Revisa el permiso%' then raise; end if; end;
  execute 'reset role';
  update public.workers set access_enabled=false where user_id=actor;
  execute 'set local role authenticated';
  begin
    insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility,video_authorized)
      values(post_id,actor,'Revoked',actor||'/campus/'||post_id||'.mp4','video','published','community',true);
    raise exception 'Revoked permission accepted';
  exception when raise_exception then if sqlerrm not like 'Revisa el permiso%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  insert into public.community_posts(id,author_user_id,body,media_path,media_type,status,visibility,video_authorized)
    values(post_id,admin_id,'Admin video',admin_id||'/'||post_id||'.mp4','video','published','community',true);
  execute 'reset role';
end $$;
