-- Disposable local fixture, including an isolated storage.objects table.
do $$
declare
  author uuid := gen_random_uuid();
  viewer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  child uuid := gen_random_uuid();
  album uuid := gen_random_uuid();
  cover text := author || '/campus/' || album || '.webp';
  personal uuid := gen_random_uuid();
  personal_path text := viewer || '/' || personal || '.webp';
begin
  insert into auth.users(id) values(author),(viewer),(stranger);
  update profiles set role='section_manager' where id=author;
  insert into workers values(author,'QA',true,array['campus']);
  insert into children(id) values(child);
  insert into guardians(id,user_id) values(viewer,viewer);
  insert into child_guardians values(child,viewer,'Tutor',true);
  insert into signatures values(gen_random_uuid(),child,viewer,'Autorización de imagen y vídeo','{"portal_internal":true}',now());
  insert into storage.objects values ('community-wall',cover),('community-wall',cover||'.2.webp'),
    ('community-wall',cover||'.3.webp'), ('community-wall',cover||'.4.webp'),
    ('community-wall',personal_path),('community-wall',personal_path||'.2.webp');
  perform set_config('request.jwt.claim.sub',author::text,true);
  execute 'set local role authenticated';
  insert into community_posts(id,author_user_id,body,media_path,media_type,status,visibility,photo_count)
    values(album,author,'Campus QA',cover,'image','published','community',3);
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  insert into community_posts(id,author_user_id,child_id,body,media_path,media_type,status,visibility,photo_count)
    values(personal,viewer,child,'Familia QA',personal_path,'image','published','private',2);
  assert (select count(*)=3 from storage.objects where name like cover||'%'), 'Only published slides may be viewed';
  assert (select count(*)=2 from storage.objects where name like personal_path||'%'), 'Owner cannot see private slides';
  perform set_config('request.jwt.claim.sub',stranger::text,true);
  assert not exists(select 1 from storage.objects), 'Unlinked user saw a photo';
  execute 'reset role';
  insert into guardians(id,user_id) values(stranger,stranger);
  insert into child_guardians values(child,stranger,'Tutor',false);
  execute 'set local role authenticated';
  assert not exists(select 1 from storage.objects where name like personal_path||'%'), 'Private slide exposed';
  assert (select count(*)=3 from storage.objects where name like cover||'%'), 'Community missing slides';
  execute 'reset role';
  update community_posts set status='rejected' where id=album;
  execute 'set local role authenticated';
  assert not exists(select 1 from storage.objects where name like cover||'%'), 'Rejected album still visible';
  execute 'reset role';
  raise notice 'PASS carousel read permissions, private and public visibility, rejection, count limit';
end $$;
