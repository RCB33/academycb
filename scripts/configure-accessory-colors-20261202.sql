-- Existing accessory classification only; do not infer missing/truncated color names.
begin;
do $$
declare baseline text; backpack public.store_products%rowtype; ball public.store_products%rowtype;
begin
 select md5(string_agg(to_jsonb(p)::text,'' order by id)) into baseline from public.payments p;
 select * into strict backpack from public.store_products where id='0ef016ac-1012-4c83-9df5-107a679f156b' and name='Mochila Nike de fútbol · Azul marino' for update;
 select * into strict ball from public.store_products where id='19980048-846e-4ab7-a23a-07f5f3360e13' and name='Balón de fútbol Nike Academy' for update;
 if exists(select 1 from public.order_items where product_id in(backpack.id,ball.id)) then raise exception 'Revisar pedidos de accesorios antes de cambiar sus opciones';end if;
 if backpack.variant_type='size' then
  if backpack.sizes<>array['Unica'] then raise exception 'Han cambiado las opciones de la mochila';end if;
  update public.store_products set variant_type='color',stock_by_size=jsonb_build_object('Azul marino',stock_by_size->'Unica') where id=backpack.id;
 end if;
 update public.store_products set variant_type='color' where id=ball.id and variant_type='size';
 if exists(select 1 from public.store_products where (id=backpack.id and stock<>backpack.stock) or (id=ball.id and stock<>ball.stock)) then raise exception 'Accessory stock changed';end if;
 if baseline is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p) then raise exception 'Payments changed';end if;
end $$;
commit;
