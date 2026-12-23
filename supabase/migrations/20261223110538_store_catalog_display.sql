-- Presentation only. Null keeps the existing collection's default merchandising.
alter table public.store_products
  add column catalog_category text check (catalog_category in ('kit','outerwear','accessories')),
  add column catalog_position integer check (catalog_position between 1 and 999),
  add column catalog_name text check (char_length(btrim(catalog_name)) between 1 and 60);
