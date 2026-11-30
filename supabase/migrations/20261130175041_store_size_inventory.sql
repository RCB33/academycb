-- The production catalogue is empty. Do not invent a size distribution if that changes.
lock table public.store_products in share row exclusive mode;
do $$begin if exists(select 1 from public.store_products) then raise exception 'El catálogo necesita una distribución de existencias revisada antes de migrar';end if;end $$;
alter table public.store_products add column stock_by_size jsonb not null default '{}'::jsonb;
alter table public.orders add column request_key uuid unique, add column request_hash text;

create function private.validate_product_inventory() returns trigger language plpgsql security invoker set search_path='' as $$
declare entry record; total integer:=0; labels text[]:='{}';
begin
 if jsonb_typeof(new.stock_by_size)<>'object' or new.stock_by_size='{}'::jsonb then raise exception 'Indica las existencias por talla';end if;
 for entry in select * from jsonb_each(new.stock_by_size) loop
  if length(entry.key) not between 1 and 20 or entry.key<>btrim(entry.key) or lower(entry.key)=any(labels) or entry.key in ('__proto__','constructor','prototype')
    or jsonb_typeof(entry.value)<>'number' or entry.value::text !~ '^[0-9]{1,6}$' or entry.value::text::integer>100000 then raise exception 'Tallas o existencias no válidas';end if;
  labels:=array_append(labels,lower(entry.key));total:=total+entry.value::text::integer;
 end loop;
 if cardinality(labels)>20 then raise exception 'Máximo 20 tallas por producto';end if;
 if tg_op='UPDATE' and exists(select 1 from public.order_items i join public.orders o on o.id=i.order_id where i.product_id=old.id and o.status in ('pending','paid','shipped') and not (new.stock_by_size ? i.size)) then raise exception 'Hay pedidos pendientes de esa talla. Consérvala con cero unidades';end if;
 new.stock:=total;new.sizes:=array(select jsonb_object_keys(new.stock_by_size) order by 1);new.updated_at:=clock_timestamp();
 return new;
end $$;
revoke all on function private.validate_product_inventory() from public,anon,authenticated;
create trigger product_inventory before insert or update on public.store_products for each row execute function private.validate_product_inventory();

-- Existing public ordering capability, with server prices, sorted locks and size checks.
drop function public.place_store_order(text,text,text,jsonb);
create function public.place_store_order(customer_name_input text,customer_email_input text,customer_phone_input text,items_input jsonb,request_key_input uuid default null)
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
  if nullif(item->>'size','') is null or not (product.stock_by_size ? (item->>'size')) then raise exception 'Talla no disponible';end if;
  total:=total+product.price*qty;
 end loop;
 for grouped in select (v->>'product_id')::uuid id,v->>'size' size,sum((v->>'quantity')::integer) quantity from jsonb_array_elements(items_input) v group by 1,2 loop
  select * into strict product from public.store_products where id=grouped.id;
  if (product.stock_by_size->>grouped.size)::integer<grouped.quantity then raise exception 'Stock insuficiente para % · talla %',product.name,grouped.size;end if;
 end loop;
 insert into public.orders(customer_name,customer_email,customer_phone,total_amount,status,payment_method,request_key,request_hash)
 values(trim(customer_name_input),lower(trim(customer_email_input)),trim(customer_phone_input),total,'pending','manual',request_key_input,fingerprint) returning id into new_order;
 for item in select * from jsonb_array_elements(items_input) loop
  qty:=(item->>'quantity')::integer;
  select * into strict product from public.store_products where id=(item->>'product_id')::uuid;
  insert into public.order_items(order_id,product_id,product_name,quantity,price,size) values(new_order,product.id,product.name,qty,product.price,item->>'size');
  update public.store_products set stock_by_size=jsonb_set(stock_by_size,array[item->>'size'],to_jsonb((stock_by_size->>(item->>'size'))::integer-qty)) where id=product.id;
 end loop;
 return new_order;
end $$;
revoke all on function public.place_store_order(text,text,text,jsonb,uuid) from public;
grant execute on function public.place_store_order(text,text,text,jsonb,uuid) to anon,authenticated;

create or replace function public.restore_cancelled_order_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare line record;
begin
 if old.stock_released_at is not null and new.status<>'cancelled' then raise exception 'Este pedido ya liberó el stock. Crea un pedido nuevo.';end if;
 if new.status='cancelled' and old.status<>'cancelled' and new.stock_released_at is null then
  if old.status<>'pending' or exists(select 1 from public.payments p where p.type='shop' and p.ref_id=new.id and (p.status in ('paid','refunded') or exists(select 1 from public.manual_receipt_allocations a where a.payment_id=p.id and a.voided_at is null) or exists(select 1 from public.receipt_checkout_attempts a where a.payment_id=p.id and a.state in ('creating','open','paid')) or exists(select 1 from public.billing_request_items i join public.billing_requests b on b.id=i.request_id where i.payment_id=p.id and b.state<>'cancelled' and (b.expires_at>now() or b.state in ('processing','active','completed'))))) then raise exception 'Este pedido tiene cobros o entregas que revisar antes de cancelarlo';end if;
  perform 1 from public.store_products where id in(select product_id from public.order_items where order_id=new.id) order by id for update;
  for line in select product_id,size,sum(quantity)::integer quantity from public.order_items where order_id=new.id and product_id is not null group by product_id,size loop
   update public.store_products set stock_by_size=jsonb_set(stock_by_size,array[line.size],to_jsonb(coalesce((stock_by_size->>line.size)::integer,0)+line.quantity)) where id=line.product_id;
  end loop;
  new.stock_released_at:=now();
 end if;
 return new;
end $$;
revoke all on function public.restore_cancelled_order_stock() from public,anon,authenticated;

create function public.manage_store_order(order_input uuid,status_input text) returns void language plpgsql security invoker set search_path='' as $$
declare current_status text;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Solo administración puede gestionar pedidos';end if;
 if status_input not in ('completed','cancelled') or status_input is null then raise exception 'Estado de pedido no válido';end if;
 select status into strict current_status from public.orders where id=order_input for update;
 if current_status=status_input then return;end if;
 if current_status='cancelled' or (status_input='cancelled' and current_status<>'pending') then raise exception 'Revisa este pedido antes de cambiar su estado';end if;
 update public.orders set status=status_input where id=order_input;
end $$;
revoke all on function public.manage_store_order(uuid,text) from public,anon;
grant execute on function public.manage_store_order(uuid,text) to authenticated;
