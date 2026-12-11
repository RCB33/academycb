begin;
do $$
declare sku uuid:=gen_random_uuid(); second_sku uuid:=gen_random_uuid(); actor uuid; good uuid; duplicate uuid;
  request_key uuid:=gen_random_uuid(); lines jsonb; revision_lines jsonb; old_token uuid; new_token uuid; att uuid; result jsonb;
  receipt uuid; original_ids uuid[]; digest_before text; site text:='https://www.academycostabrava.com';
begin
  select array_agg(id),md5(string_agg(to_jsonb(p)::text,'' order by id)) into original_ids,digest_before from public.payments p;
  select id into strict actor from public.profiles where role='admin' order by id limit 1;
  insert into public.store_products(id,name,description,price,stock_by_size,is_active) values
    (sku,'Camiseta QA','Fixture',20,'{"S":8,"M":2}',true),(second_sku,'Pantalón QA','Fixture',15,'{"M":2}',true);
  lines:=jsonb_build_array(jsonb_build_object('product_id',sku,'size','S','quantity',2));
  execute 'set local role anon';
  assert not has_function_privilege('authenticated','public.revise_store_order(uuid,uuid,int,boolean,text,text,text,jsonb)','EXECUTE');
  good:=public.place_store_order('Familia QA','store@example.invalid','600000000',lines,request_key);
  duplicate:=public.place_store_order('Familia QA','store@example.invalid','600000000',lines,gen_random_uuid());
  execute 'set local role service_role';
  select id into strict receipt from public.payments where type='shop' and ref_id=good;
  old_token:=(public.store_link_at_revision(good,0,'test',site)->>'token')::uuid;
  att:=(public.prepare_store_checkout(good,old_token,'test',site,true)#>>'{attempt,id}')::uuid;
  update public.receipt_checkout_attempts set stripe_session_id='cs_fixture_'||att,state='open' where id=att;
  revision_lines:=jsonb_build_array(jsonb_build_object('product_id',sku,'quantity',1,'size','M','price',20),
      jsonb_build_object('product_id',second_sku,'quantity',1,'size','M','price',12.50));
  begin perform public.revise_store_order(gen_random_uuid(),good,0,false,'QA','qa@example.invalid','',revision_lines);raise exception 'Unauthorised';exception when others then assert sqlerrm like 'Solo administración%';end;
  result:=public.revise_store_order(actor,good,0,false,'Familia corregida','updated@example.invalid','600000001',revision_lines);
  assert result->>'expire'=att::text and (select total_amount=40 and admin_revision=0 from public.orders where id=good);
  update public.receipt_checkout_attempts set state='expired' where id=att;
  begin perform public.revise_store_order(actor,good,0,false,'QA','qa@example.invalid','',jsonb_set(revision_lines,'{0,quantity}','3'));raise exception 'Oversold';exception when others then assert sqlerrm like 'Stock insuficiente%';end;
  assert (select token=old_token from public.store_payment_links where order_id=good);
  result:=public.revise_store_order(actor,good,0,false,'Familia corregida','updated@example.invalid','600000001',revision_lines);
  assert (result->>'saved')::boolean;
  assert exists(select 1 from public.orders where id=good and admin_revision=1 and customer_email='updated@example.invalid' and total_amount=32.50);
  assert (select count(*)=2 and sum(quantity*price)=32.50 from public.order_items where order_id=good);
  assert exists(select 1 from public.payments where id=receipt and amount=32.50 and status='pending');
  assert (select stock_by_size='{"S":6,"M":1}'::jsonb from public.store_products where id=sku);
  new_token:=(public.store_link_at_revision(good,1,'test',site)->>'token')::uuid;
  assert new_token<>old_token;
  begin perform public.prepare_store_checkout(good,old_token,'test',site,true);raise exception 'Old token accepted';exception when others then assert sqlerrm='Invalid link';end;
  begin perform public.store_link_at_revision(good,0,'test',site);raise exception 'Stale cart';exception when others then assert sqlerrm like 'El pedido ha cambiado%';end;
  begin perform public.revise_store_order(actor,good,0,true,null,null,null,null);raise exception 'Stale edit';exception when others then assert sqlerrm like 'El pedido ha cambiado%';end;
  perform public.revise_store_order(actor,duplicate,0,true,null,null,null,null);
  assert exists(select 1 from public.payments where ref_id=duplicate and type='shop' and status='cancelled');
  assert (select stock_by_size='{"S":8,"M":1}'::jsonb from public.store_products where id=sku);
  assert (select stock_by_size='{"M":1}'::jsonb from public.store_products where id=second_sku);
  att:=(public.prepare_store_checkout(good,new_token,'live',site,true)#>>'{attempt,id}')::uuid;
  perform public.confirm_store_checkout('evt-qa-'||att,'checkout.session.completed',att,'cs-qa-'||att,true,3250,'eur','paid','pi-qa-'||att);
  begin perform public.revise_store_order(actor,good,1,true,null,null,null,null);raise exception 'Paid order cancelled';exception when others then assert sqlerrm like 'Solo se pueden corregir%' or sqlerrm like 'Revisa el recibo%';end;
  assert digest_before=(select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p where id=any(original_ids));
end $$;
rollback;
