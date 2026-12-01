alter table public.store_products add column size_guide_url text;
alter table public.store_products add constraint store_size_guide_url_format check (
  size_guide_url is null or size_guide_url ~ '^https://[a-zA-Z0-9.-]+/storage/v1/object/public/size-guides/guides/[a-f0-9-]{36}\.(jpg|png|webp|pdf)$'
);
-- Public catalogue assets only. Existing products and inventory stay unchanged.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('size-guides','size-guides',true,5242880,array['image/jpeg','image/png','image/webp','application/pdf']);
create policy size_guides_admin_read on storage.objects for select to authenticated
using (bucket_id='size-guides' and (select public.is_admin()));
create policy size_guides_admin_insert on storage.objects for insert to authenticated
with check (bucket_id='size-guides' and (select public.is_admin()) and name ~ '^guides/[a-f0-9-]{36}\.(jpg|png|webp|pdf)$');
-- Uploads have immutable random names. Removing a guide from a product never
-- removes its file, because other products can reuse it.
create policy size_guides_admin_delete on storage.objects for delete to authenticated
using (bucket_id='size-guides' and (select public.is_admin()));
