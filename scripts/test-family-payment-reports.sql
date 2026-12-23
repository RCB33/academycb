-- Only inside a rollback transaction with synthetic users; no provider calls.
do $$
declare parent uuid:=gen_random_uuid(); second_parent uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 staff uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid(); kid uuid:=gen_random_uuid();
 bill uuid:=gen_random_uuid(); v timestamptz; r uuid; paid date:=current_date-1; other uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data)
 select id,'test-'||id||'@example.invalid','{"full_name":"Fixture"}'::jsonb from unnest(array[parent,second_parent,stranger,staff]) id;
 update public.profiles set role='admin' where id=staff;
 insert into public.children(id,full_name,birth_year) values(kid,'QA Ficticio',2017);
 insert into public.guardians(id,user_id,full_name,phone) values(g,parent,'Tutor QA','600000001'),(g2,second_parent,'Tutor QA dos','600000002');
 insert into public.child_guardians(child_id,guardian_id) values(kid,g),(kid,g2);
 insert into public.payments(id,type,child_id,amount,status,description,due_date)
 values(bill,'academy',kid,75,'pending','QA cuota',paid) returning updated_at into v;
 insert into public.payments(id,type,child_id,amount,status,description,due_date,stripe_invoice_id)
 values(other,'academy',kid,75,'pending','QA Stripe',paid,'in_qa_'||other);
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 execute 'set local role authenticated';
 begin
  perform public.submit_family_payment_report(bill,v,25,'cash',paid,'',null);
  raise exception 'FAIL foreign guardian';
 exception when raise_exception then if sqlerrm not like 'Recibo no disponible%' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',parent::text,true);
 if not exists(select 1 from public.family_report_status() where payment_id=other and busy) then raise exception 'FAIL online'; end if;
 begin
  perform public.submit_family_payment_report(bill,v,76,'cash',paid,'',null);
  raise exception 'FAIL overpayment';
 exception when raise_exception then if sqlerrm not like 'Revisa la fecha%' then raise; end if; end;
 begin
  perform public.submit_family_payment_report(bill,v,25,'cash',current_date+2,'',null);
  raise exception 'FAIL future receipt';
 exception when raise_exception then if sqlerrm not like 'Revisa la fecha%' then raise; end if; end;
 begin
  perform public.submit_family_payment_report(bill,v,25,'cash',paid,'',stranger::text||'/'||gen_random_uuid()||'.pdf');
  raise exception 'FAIL unowned proof';
 exception when raise_exception then if sqlerrm not like 'Justificante%' then raise; end if; end;
 begin
  perform public.submit_family_payment_report(bill,v-interval '10 seconds',25,'cash',paid,'',null);
  raise exception 'FAIL stale portal';
 exception when raise_exception then if sqlerrm not like 'Recibo no disponible%' then raise; end if; end;
 r:=public.submit_family_payment_report(bill,v,25,'bizum',paid,'QA',null);
 if exists(select 1 from public.family_payment_reports where id=r) then raise exception 'FAIL private reports'; end if;
 begin
  perform public.review_family_payment_report(r,true,25,'bizum',paid,'');
  raise exception 'FAIL guardian approval';
 exception when raise_exception then if sqlerrm<>'Sin permiso' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',second_parent::text,true);
 if not exists(select 1 from public.family_report_status() where payment_id=bill and state='pending') then raise exception 'FAIL second parent'; end if;
 begin
  perform public.submit_family_payment_report(bill,v,25,'bizum',paid,'',null);
  raise exception 'FAIL duplicate report';
 exception when raise_exception then if sqlerrm not like 'Ya hay un aviso%' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 begin
  perform public.collect_manual_batch(gen_random_uuid(),jsonb_build_array(jsonb_build_object('id',bill,'version',v,'amount',25)),25,paid,'cash','');
  raise exception 'FAIL direct collection';
 exception when raise_exception then if sqlerrm not like 'Pago comunicado%' then raise; end if; end;
 execute 'reset role';
 begin
  insert into public.payment_reminder_deliveries(id,payment_id,guardian_id,actor_id,recipient,amount_cents,status)
  values(gen_random_uuid(),bill,g,staff,'test@example.invalid',7500,'sending');
  raise exception 'FAIL reminder';
 exception when raise_exception then if sqlerrm not like 'Pago comunicado%' then raise; end if; end;
 begin
  insert into public.receipt_checkout_attempts(payment_id,mode,amount_cents,description,return_origin,state)
   values(bill,'live',7500,'QA','https://example.invalid','creating');
  raise exception 'FAIL online checkout';
 exception when raise_exception then if sqlerrm not like 'Pago comunicado%' then raise; end if; end;
 execute 'set local role authenticated';
 begin
  perform public.review_family_payment_report(r,true,80,'wise',paid,'QA saldo');
  raise exception 'FAIL excessive approval';
 exception when raise_exception then if sqlerrm not like 'El importe supera%' then raise; end if; end;
 if not exists(select 1 from public.family_payment_reports where id=r and state='pending') then raise exception 'FAIL failed confirmation lost report'; end if;
 perform public.review_family_payment_report(r,true,30,'wise',paid,'QA corrección');
 begin
  perform public.review_family_payment_report(r,true,30,'wise',paid,'QA corrección');
  raise exception 'FAIL duplicate approval';
 exception when raise_exception then if sqlerrm not like 'Este aviso ya no%' then raise; end if; end;
 if not exists(select 1 from public.family_payment_reports where id=r and reporter_id=parent and reviewer_id=staff
 and amount=25 and verified_amount=30 and method='bizum' and verified_method='wise' and state='approved')
 then raise exception 'FAIL audit'; end if;
 execute 'reset role';
 select updated_at into strict v from public.payments where id=bill and status='pending';
 if (select count(*) from public.manual_receipt_allocations where payment_id=bill and amount=30 and method='transfer')<>1 then raise exception 'FAIL partial'; end if;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',parent::text,true);
 begin
  perform public.submit_family_payment_report(bill,v,30,'wise',paid,'',null);
  raise exception 'FAIL same allocation';
 exception when raise_exception then if sqlerrm not like 'Ya consta%' then raise; end if; end;
 r:=public.submit_family_payment_report(bill,v,45,'transfer',paid,'',null);
 perform set_config('request.jwt.claim.sub',staff::text,true);
 perform public.review_family_payment_report(r,false,null,null,null,'QA revisar');
 perform set_config('request.jwt.claim.sub',parent::text,true);
 if not exists(select 1 from public.family_report_status() where payment_id=bill and state='rejected' and reason='QA revisar') then raise exception 'FAIL rejected'; end if;
 r:=public.submit_family_payment_report(bill,v,45,'cash',paid,'',null);
 perform set_config('request.jwt.claim.sub',staff::text,true);
 perform public.review_family_payment_report(r,true,45,'cash',paid,'');
 execute 'reset role';
 if not exists(select 1 from public.payments where id=bill and status='paid') or
 (select sum(amount) from public.manual_receipt_allocations where payment_id=bill)<>75 then raise exception 'FAIL final'; end if;
end $$;
set constraints all immediate;
