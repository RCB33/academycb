alter table public.orders add column admin_revision integer not null default 0,
  add column last_edited_by uuid references public.profiles(id), add column last_edited_at timestamptz;

create function public.revise_store_order(actor_input uuid, order_input uuid, revision_input integer, cancel_input boolean,
  name_input text,email_input text,phone_input text,items_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  o public.orders%rowtype; p public.payments%rowtype; a public.receipt_checkout_attempts%rowtype;
  line record; stock_row public.store_products%rowtype; available integer; total numeric;
begin
  if not exists(select 1 from public.profiles where id=actor_input and role='admin') then raise exception 'Solo administración puede editar pedidos'; end if;
  select * into strict o from public.orders where id=order_input for update;
  if o.admin_revision is distinct from revision_input then raise exception 'El pedido ha cambiado. Recarga antes de editar.'; end if;
  if o.status<>'pending' or o.stock_released_at is not null then raise exception 'Solo se pueden corregir pedidos pendientes de entrega y cobro.'; end if;
  select * into strict p from public.payments where type='shop' and ref_id=o.id for update;
  if p.status not in ('pending','failed') or p.paid_at is not null or p.stripe_payment_intent_id is not null or p.stripe_invoice_id is not null or p.amount<>o.total_amount
    or exists(select 1 from public.manual_receipt_allocations where payment_id=p.id)
    or exists(select 1 from public.billing_request_items i join public.billing_requests b on i.request_id=b.id where i.payment_id=p.id and b.state<>'cancelled')
    or exists(select 1 from public.receipt_checkout_attempts where payment_id=p.id and state='paid')
    then raise exception 'Revisa el recibo en Finanzas: tiene cobros, abonos o una vinculación previa.'; end if;
  if cancel_input is null then raise exception 'Revisa la operación.'; end if;
  if not cancel_input then
    if length(trim(coalesce(name_input,''))) not between 2 and 120 or coalesce(email_input,'') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
      or length(email_input)>200 or length(trim(coalesce(phone_input,'')))>30 then raise exception 'Revisa los datos del comprador.'; end if;
    if jsonb_typeof(items_input) is distinct from 'array' or jsonb_array_length(items_input) not between 1 and 20 then raise exception 'Añade entre 1 y 20 líneas.'; end if;
    for line in select * from jsonb_to_recordset(items_input) as x(product_id uuid,size text,quantity numeric,price numeric) loop
      if line.product_id is null or length(coalesce(line.size,'')) not between 1 and 80 or line.quantity is null or trunc(line.quantity)<>line.quantity
        or line.quantity not between 1 and 20 or line.price is null or round(line.price,2)<>line.price or line.price not between 0 and 100000 then raise exception 'Revisa los artículos, opciones, cantidades y precios.'; end if;
    end loop;
    select sum(x.quantity*x.price) into total from jsonb_to_recordset(items_input) as x(quantity int,price numeric);
    if total not between 0.50 and 1000000 then raise exception 'El total debe estar entre 0,50 € y 1.000.000 € para el pago con tarjeta.'; end if;
    perform 1 from public.store_products where id in (
      select product_id from public.order_items where order_id=o.id union select (x->>'product_id')::uuid from jsonb_array_elements(items_input) x)
      order by id for update;
    for line in
      with old_lines as (select product_id,size,sum(quantity) as qty from public.order_items where order_id=o.id group by product_id,size),
      new_lines as (select product_id,size,sum(quantity) as qty from jsonb_to_recordset(items_input) as x(product_id uuid,size text,quantity integer) group by product_id,size)
      select product_id,size,coalesce(old_lines.qty,0) old_qty,coalesce(new_lines.qty,0) new_qty from old_lines full join new_lines using(product_id,size)
    loop
      select * into stock_row from public.store_products where id=line.product_id;
      if not found or line.size is null or not stock_row.stock_by_size ? line.size then raise exception 'Revisa el catálogo: hay una opción sin existencias configuradas.'; end if;
      available:=(stock_row.stock_by_size->>line.size)::int + line.old_qty - line.new_qty;
      if available<0 or (not stock_row.is_active and line.new_qty>line.old_qty) then raise exception 'Stock insuficiente o producto oculto: % · %',stock_row.name,line.size; end if;
    end loop;
  end if;
  select * into a from public.receipt_checkout_attempts where payment_id=p.id and state in ('creating','open') order by created_at limit 1 for update;
  if found then
    if a.shop_order_id is distinct from o.id or a.stripe_session_id is null then raise exception 'Hay un pago en preparación. Recarga el pedido antes de volver a intentarlo.'; end if;
    return jsonb_build_object('expire',a.id,'session',a.stripe_session_id,'mode',a.mode);
  end if;
  -- Rotate the bearer token and invalidate retries using the original cart fingerprint.
  update public.store_payment_links set token=gen_random_uuid() where order_id=o.id;
  update public.orders set admin_revision=admin_revision+1,last_edited_by=actor_input,last_edited_at=clock_timestamp(),
    request_hash=case when request_key is null then request_hash else 'admin-edited' end where id=o.id;
  if cancel_input then
    update public.orders set status='cancelled' where id=o.id;
    -- The stock-release trigger restores each option. Older failed receipts retain their state in the general order trigger.
    update public.payments set status='cancelled',updated_at=clock_timestamp() where id=p.id and status='failed';
  else
    for line in
      select product_id,size,sum(qty)::int delta from (
        select product_id,size,quantity qty from public.order_items where order_id=o.id
        union all select product_id,size,-quantity from jsonb_to_recordset(items_input) as x(product_id uuid,size text,quantity int)
      ) changes group by product_id,size having sum(qty)<>0
    loop
      update public.store_products set stock_by_size=jsonb_set(stock_by_size,array[line.size],to_jsonb((stock_by_size->>line.size)::int+line.delta)) where id=line.product_id;
    end loop;
    delete from public.order_items where order_id=o.id;
    insert into public.order_items(order_id,product_id,product_name,size,quantity,price,variant_type)
      select o.id,s.id,s.name,x.size,x.quantity,x.price,s.variant_type from jsonb_to_recordset(items_input) as x(product_id uuid,size text,quantity int,price numeric)
      join public.store_products s on s.id=x.product_id;
    update public.orders set customer_name=trim(name_input),customer_email=lower(trim(email_input)),customer_phone=trim(phone_input),total_amount=total where id=o.id;
    update public.payments set amount=total,description='Pedido · '||trim(name_input),updated_at=clock_timestamp() where id=p.id;
  end if;
  return jsonb_build_object('saved',true,'revision',revision_input+1);
end $$;
revoke all on function public.revise_store_order(uuid,uuid,int,boolean,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.revise_store_order(uuid,uuid,int,boolean,text,text,text,jsonb) to service_role;

-- Verify the snapshot while holding the same order lock used for edits.
create function public.store_link_at_revision(order_input uuid,revision_input int,mode_input text,origin_input text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.orders where id=order_input and admin_revision=revision_input for update;
  if not found then raise exception 'El pedido ha cambiado. Recarga antes de continuar.'; end if;
  return public.prepare_store_checkout(order_input,null,mode_input,origin_input,false);
end $$;
revoke all on function public.store_link_at_revision(uuid,int,text,text) from public,anon,authenticated;
grant execute on function public.store_link_at_revision(uuid,int,text,text) to service_role;
