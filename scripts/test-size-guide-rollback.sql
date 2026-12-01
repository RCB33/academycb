-- Run after the size-guide migration; no rows survive this fixture.
begin;
create temp table guide_baseline as select count(*) as n, md5(string_agg(to_jsonb(p)::text,'' order by id)) as digest from public.payments p;
select set_config('request.jwt.claim.sub',(select id::text from public.profiles where role='admin' limit 1),true);
set local role authenticated;
insert into public.store_products(id,name,description,price,stock_by_size,image_url,is_active,size_guide_url)
values ('00000000-0000-4000-8000-000000000091','QA size guide rollback','Fixture',10,'{"S":2,"M":3}', 'https://example.invalid/photo.jpg',false,'https://pnaitrnthhclyzfdvgbp.supabase.co/storage/v1/object/public/size-guides/guides/00000000-0000-4000-8000-000000000091.pdf');
insert into storage.objects(bucket_id,name) values ('size-guides','guides/00000000-0000-4000-8000-000000000091.pdf');
update public.store_products set size_guide_url=null where id='00000000-0000-4000-8000-000000000091';
do $$begin
 if not exists(select 1 from public.store_products where id='00000000-0000-4000-8000-000000000091' and stock=5 and stock_by_size='{"S":2,"M":3}' and size_guide_url is null) then raise exception 'Guide update changed inventory';end if;
end$$;
reset role;
select set_config('request.jwt.claim.sub',(select id::text from public.profiles where role='guardian' limit 1),true);
set local role authenticated;
do $$begin
 begin
  insert into storage.objects(bucket_id,name) values ('size-guides','guides/00000000-0000-4000-8000-000000000092.pdf');
  raise exception 'Guardian could upload';
 exception when insufficient_privilege then null;end;
 update public.store_products set size_guide_url='https://pnaitrnthhclyzfdvgbp.supabase.co/storage/v1/object/public/size-guides/guides/00000000-0000-4000-8000-000000000091.pdf' where id='00000000-0000-4000-8000-000000000091';
 if found then raise exception 'Guardian could modify product';end if;
 if exists(select 1 from storage.objects where bucket_id='size-guides') then raise exception 'Guardian could list private storage metadata';end if;
end$$;
reset role;
do $$begin
 if not exists(select 1 from storage.objects where bucket_id='size-guides' and name='guides/00000000-0000-4000-8000-000000000091.pdf') then raise exception 'Shared file removed';end if;
 if exists(select 1 from guide_baseline where n<>(select count(*) from public.payments) or digest<>(select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p)) then raise exception 'Payments changed';end if;
end$$;
select 'PASS: admin writes, family rejection, guide removal preserves shared file and stock, payments unchanged; rolled back' as result;
rollback;
