-- Equipment + reviewed payment fixtures; rollback includes acceptance, manual ledger and email outbox.
-- No provider requests, messages, existing payment updates or Auth API calls.
begin;
do $$
declare actor uuid; owner uuid; p public.membership_plans%rowtype; g public.teams%rowtype; r uuid; child uuid; member uuid; guardian uuid; bill uuid;
 d jsonb; ctx jsonb; review jsonb; payment public.payments%rowtype; original_ids uuid[]; baseline text; scenario int; starts date; price numeric; fee_on boolean; plus_on boolean;
 batch uuid:=gen_random_uuid(); family_requests uuid[]:='{}'; family_email text:='qa-reviewed-family-'||gen_random_uuid()||'@example.invalid'; email_value text; result jsonb;
begin
 select array_agg(id),md5(string_agg(row_to_json(x)::text,'' order by id)) into original_ids,baseline from public.payments x;
 select id into strict actor from public.profiles where role='admin' order by id limit 1;
 select * into strict p from public.membership_plans where sessions_per_week=1 and is_active and season_end='2027-05-31' order by created_at limit 1;
 select * into strict g from public.teams where status='active' and public_offer->>'kind'='field' and max_players is null order by created_at limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 for scenario in 1..8 loop
  starts:=case when scenario=5 then '2026-11-27'::date else '2026-12-01'::date end;
  price:=case when scenario=3 then 60 else 75 end;fee_on:=scenario=2;plus_on:=scenario=2;
  email_value:=case when scenario in (7,8) then family_email else 'qa-reviewed-'||gen_random_uuid()||'@example.invalid' end;
  d:=jsonb_build_object('plan',to_jsonb(p)||jsonb_build_object('price',75,'enrollment_fee',30),'groups',jsonb_build_array(to_jsonb(g)),'start_date',starts,'payment_choice','monthly_card',
   'quote',jsonb_build_object('percent',100,'first_month',75,'enrollment_fee',30,'plus',50));
  d:=d||jsonb_build_object('equipment',jsonb_build_object('product_id','08233f36-e02a-435d-a4f3-b853ccd21018','name','QA Uniforme Academy','price',case when scenario=7 then 0 else 65 end,'size',case when scenario=7 then '' else 'S' end,'foot_size',case when scenario=7 then '' else '34.5' end,'owns',scenario=7,'acknowledged',true));
  d:=jsonb_set(d,'{quote,equipment}',to_jsonb(case when scenario=7 then 0 else 65 end));
  insert into public.enrollment_requests(service,activity_name,child_name,birth_date,guardian_name,email,phone,academy_details)
   values('academy','QA REVIEW CASH ROLLBACK','QA CASH '||gen_random_uuid(),'2016-01-01','QA CASH PARENT '||email_value,email_value,'600000000',d) returning id into r;
  review:=jsonb_build_object('monthly_price',price,'payment_choice',case when scenario=3 then 'cash' else 'monthly_card' end,'price_reason','Descuento acordado de prueba','history_reviewed',true,'equipment_reviewed',true,
    'paid_months',case when scenario in(4,8) then '[]'::jsonb when scenario=5 then '[{"month":"2026-11","paid_date":"2026-11-28"},{"month":"2026-12","paid_date":"2026-12-01"}]'::jsonb else '[{"month":"2026-12","paid_date":"2026-12-01"}]'::jsonb end);
  execute 'set local role authenticated';
  ctx:=public.academy_request_review_context(r);
  if scenario=6 then
   begin perform public.accept_reviewed_academy_request(r,starts,false,ctx->>'revision',false,jsonb_set(review,'{equipment_reviewed}','false'));raise exception 'Unreviewed kit accepted';exception when others then if sqlerrm='Unreviewed kit accepted' then raise;end if;end;
   begin perform public.accept_academy_request(r);raise exception 'Kit review bypassed';exception when others then if sqlerrm='Kit review bypassed' then raise;end if;end;
   begin perform public.accept_reviewed_academy_request(r,starts,false,ctx->>'revision',false,jsonb_set(review,'{paid_months}','[{"month":"2027-01","paid_date":"2026-12-01"}]'));raise exception 'Future month accepted';exception when others then if sqlerrm='Future month accepted' then raise;end if;end;
   begin perform public.accept_reviewed_academy_request(r,starts,false,ctx->>'revision',false,jsonb_set(review,'{history_reviewed}','false'));raise exception 'Unconfirmed cash accepted';exception when others then if sqlerrm='Unconfirmed cash accepted' then raise;end if;end;
   begin perform public.accept_reviewed_academy_request(r,starts,false,ctx->>'revision',false,jsonb_set(review,'{paid_months}','[{"month":"2026-12","paid_date":"2090-01-01"}]'));raise exception 'Future cash date accepted';exception when others then if sqlerrm='Future cash date accepted' then raise;end if;end;
   if (select status from public.enrollment_requests where id=r)<>'new' then raise exception 'Rejected acceptance partly committed';end if;
  end if;
  child:=public.accept_reviewed_academy_request(r,starts,fee_on,ctx->>'revision',plus_on,review);
  begin perform public.accept_reviewed_academy_request(r,starts,fee_on,ctx->>'revision',plus_on,review);raise exception 'Accepted twice';exception when others then if sqlerrm='Accepted twice' then raise;end if;end;
  execute 'reset role';
  select academy_details into d from public.enrollment_requests where id=r;member:=(d->'accepted'->>'membership_id')::uuid;
  if (d->'accepted'->>'equipment')::numeric is distinct from (case when scenario=7 then 0 else 65 end) then raise exception 'Wrong accepted kit amount';end if;
  if (select count(*) from public.payments where ref_id=member and concept_code='kit')<>(case when scenario=7 then 0 else 1 end) then raise exception 'Missing or duplicate kit receipt';end if;
  if scenario<>7 and not exists(select 1 from public.payments where ref_id=member and concept_code='kit' and amount=65 and status='pending' and covered_month is null and description like '%S%34.5%') then raise exception 'Wrong kit receipt or missing sizes';end if;
  if d->'admin_review'->'equipment_reviewed' is distinct from 'true'::jsonb then raise exception 'Missing equipment review evidence';end if;
  if not exists(select 1 from public.academy_memberships where id=member and monthly_price=price and history_reviewed_at is not null and agreed_payment_method=case when scenario=3 then 'cash' else 'stripe' end) then raise exception 'Review/price/payment preference missing';end if;
  if d->'admin_review'->'payments'->>'original_price'<>'75' then raise exception 'Original tariff lost';end if;
  select * into strict payment from public.payments where ref_id=member and concept_code='monthly' and covered_month='2026-12';
  if scenario not in(4,8) then
   if payment.status<>'paid' or payment.method<>'cash' or payment.amount<>price then raise exception 'Cash December not recorded';end if;
   if (select sum(amount) from public.manual_receipt_allocations where payment_id=payment.id and voided_at is null)<>price then raise exception 'Cash ledger missing';end if;
  elsif payment.status<>'pending' then raise exception 'Unpaid December marked paid';end if;
  select guardian_id into strict guardian from public.child_guardians where child_id=child;
  if not exists(select 1 from public.guardians where id=guardian and user_id is not null) then
   owner:=gen_random_uuid();insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values(owner,email_value,'{"full_name":"QA ROLLBACK"}','{}');
   update public.guardians set user_id=owner where id=guardian;
  end if;
  if scenario in(7,8) then
   family_requests:=array_append(family_requests,r);
   update public.enrollment_requests set academy_details=academy_details||jsonb_build_object('family_batch_id',batch) where id=r;
  elsif scenario<>3 then
   execute 'set local role service_role';
   bill:=public.create_enrollment_billing_request(r,actor,guardian,'test');
   if public.create_enrollment_billing_request(r,actor,guardian,'test')<>bill then raise exception 'Duplicate link';end if;
   execute 'reset role';
   if exists(select 1 from public.billing_request_items i join public.payments x on x.id=i.payment_id where i.request_id=bill and x.status='paid') then raise exception 'Paid cash included in Stripe';end if;
   if coalesce((select sum(amount_cents) from public.billing_request_items where request_id=bill and phase='initial'),0)<>(case when scenario=2 then 14500 when scenario=4 then 14000 else 6500 end) then raise exception 'Wrong Stripe initial amount';end if;
   if (select min(due_date) from public.billing_request_items where request_id=bill and phase='recurring')<>'2027-01-01'::date or (select count(*) from public.billing_request_items where request_id=bill and phase='recurring')<>5 then raise exception 'Stripe not starting January';end if;
  end if;
 end loop;
 insert into public.family_billing_batches(id) values(batch);
 insert into public.family_billing_members(batch_id,request_id) select batch,unnest(family_requests);
 execute 'set local role service_role';
 result:=public.prepare_family_billing(batch,actor,'test');
 execute 'reset role';
 if result->>'status'<>'ready' then raise exception 'Family not ready';end if;
 if (select sum(amount_cents) from public.billing_request_items where request_id=batch and phase='initial')<>14000 then raise exception 'Family recharges paid December';end if;
 if (select sum(amount_cents) from public.billing_request_items where request_id=batch and due_date='2027-01-01')<>15000 then raise exception 'Wrong January family total';end if;
 if exists(select 1 from public.billing_request_items i join public.payments x on x.id=i.payment_id where i.request_id=batch and x.status='paid') then raise exception 'Family cash included';end if;
 if exists(select 1 from public.billing_request_items i join public.payments x on x.id=i.payment_id where x.concept_code='kit' and i.phase<>'initial') then raise exception 'Kit became recurring';end if;
 if baseline is distinct from (select md5(string_agg(row_to_json(x)::text,'' order by id)) from public.payments x where id=any(original_ids)) then raise exception 'Existing payments changed';end if;
end $$;
rollback;
select 'PASS: one-off equipment with size/shoe size, owned kit at zero, explicit admin review, cash reconciliation, individual/family billing, retries, unchanged originals; rollback complete' as result,count(*) as payments,md5(string_agg(row_to_json(x)::text,'' order by id)) as digest from public.payments x;
