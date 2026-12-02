-- Reuse the inventory key as a variant value; preserve historical orders as sizes.
alter table public.store_products add column variant_type text not null default 'size' check (variant_type in ('size','color'));
alter table public.order_items add column variant_type text not null default 'size' check (variant_type in ('size','color'));
comment on column public.order_items.variant_type is 'Snapshot from the product at order creation; never supplied by the cart.';
create or replace function private.validate_product_inventory() returns trigger language plpgsql security invoker set search_path='' as $$
declare entry record; total integer:=0; labels text[]:='{}';
begin
 if jsonb_typeof(new.stock_by_size)<>'object' or new.stock_by_size='{}'::jsonb then raise exception 'Indica las existencias por talla o color';end if;
 for entry in select * from jsonb_each(new.stock_by_size) loop
  if length(entry.key) not between 1 and 80 or entry.key<>btrim(entry.key) or lower(entry.key)=any(labels) or entry.key in ('__proto__','constructor','prototype')
    or jsonb_typeof(entry.value)<>'number' or entry.value::text !~ '^[0-9]{1,6}$' or entry.value::text::integer>100000 then raise exception 'Opciones o existencias no válidas';end if;
  labels:=array_append(labels,lower(entry.key));total:=total+entry.value::text::integer;
 end loop;
 if cardinality(labels)>20 then raise exception 'Máximo 20 opciones por producto';end if;
 if tg_op='UPDATE' and exists(select 1 from public.order_items i join public.orders o on o.id=i.order_id where i.product_id=old.id and o.status in ('pending','paid','shipped') and not (new.stock_by_size ? i.size)) then raise exception 'Hay pedidos pendientes de esa opción. Consérvala con cero unidades';end if;
 if tg_op='UPDATE' and new.variant_type<>old.variant_type and exists(select 1 from public.order_items i join public.orders o on o.id=i.order_id where i.product_id=old.id and o.status in ('pending','paid','shipped')) then raise exception 'Hay pedidos pendientes. Conserva el tipo de opción hasta terminarlos';end if;
 new.stock:=total;new.sizes:=array(select jsonb_object_keys(new.stock_by_size) order by 1);new.updated_at:=clock_timestamp();
 return new;
end $$;
revoke all on function private.validate_product_inventory() from public,anon,authenticated;
create or replace function public.place_store_order(customer_name_input text,customer_email_input text,customer_phone_input text,items_input jsonb,request_key_input uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare new_order uuid; item jsonb; product public.store_products%rowtype; qty integer; total numeric:=0; grouped record; fingerprint text; previous public.orders%rowtype;
begin
 if customer_name_input is null or customer_email_input is null or customer_phone_input is null or items_input is null
 or length(trim(customer_name_input)) not between 2 and 120 or position('@' in customer_email_input)<2
 or length(trim(customer_email_input))>200 or length(trim(customer_phone_input)) not between 6 and 30
 or jsonb_typeof(items_input)<>'array' or jsonb_array_length(items_input) not between 1 and 20 then raise exception 'Datos de pedido inválidos'; end if;
 fingerprint:=md5(jsonb_build_array(trim(customer_name_input),lower(trim(customer_email_input)),trim(customer_phone_input),items_input)::text);
 if request_key_input is not null then
  perform pg_advisory_xact_lock(hashtextextended(request_key_input::text,761));
  select * into previous from public.orders where request_key=request_key_input;
  if found then
   if previous.request_hash is distinct from fingerprint then raise exception 'La solicitud de pedido ha cambiado. Revisa el carrito antes de reenviar';end if;
   return previous.id;
  end if;
 end if;
 perform 1 from public.store_products where id in (select (v->>'product_id')::uuid from jsonb_array_elements(items_input) v) order by id for update;
 for item in select * from jsonb_array_elements(items_input) loop
  if item->>'quantity' is null or item->>'quantity' !~ '^[0-9]{1,2}$' then raise exception 'Cantidad inválida';end if;
  qty:=(item->>'quantity')::integer;
  if qty not between 1 and 20 then raise exception 'Cantidad inválida';end if;
  select * into product from public.store_products where id=(item->>'product_id')::uuid and is_active;
  if not found or product.price is null or product.price<0 or product.price*100<>trunc(product.price*100) then raise exception 'Producto no disponible';end if;
  if nullif(item->>'size','') is null or not (product.stock_by_size ? (item->>'size')) then raise exception 'Opción no disponible';end if;
  total:=total+product.price*qty;
 end loop;
 for grouped in select (v->>'product_id')::uuid id,v->>'size' size,sum((v->>'quantity')::integer) quantity from jsonb_array_elements(items_input) v group by 1,2 loop
  select * into strict product from public.store_products where id=grouped.id;
  if (product.stock_by_size->>grouped.size)::integer<grouped.quantity then raise exception 'Stock insuficiente para % · % %',product.name,case when product.variant_type='color' then 'color' else 'talla' end,grouped.size;end if;
 end loop;
 insert into public.orders(customer_name,customer_email,customer_phone,total_amount,status,payment_method,request_key,request_hash)
 values(trim(customer_name_input),lower(trim(customer_email_input)),trim(customer_phone_input),total,'pending','manual',request_key_input,fingerprint) returning id into new_order;
 for item in select * from jsonb_array_elements(items_input) loop
  qty:=(item->>'quantity')::integer;
  select * into strict product from public.store_products where id=(item->>'product_id')::uuid;
  insert into public.order_items(order_id,product_id,product_name,quantity,price,size,variant_type) values(new_order,product.id,product.name,qty,product.price,item->>'size',product.variant_type);
  update public.store_products set stock_by_size=jsonb_set(stock_by_size,array[item->>'size'],to_jsonb((stock_by_size->>(item->>'size'))::integer-qty)) where id=product.id;
 end loop;
 return new_order;
end $$;
revoke all on function public.place_store_order(text,text,text,jsonb,uuid) from public;
grant execute on function public.place_store_order(text,text,text,jsonb,uuid) to anon,authenticated;
