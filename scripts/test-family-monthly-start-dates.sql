-- Only included by the disposable parent self-service fixture.
savepoint family_dates;
set local role service_role;
delete from payments;
update academy_memberships set monthly_price=75, end_date='2090-05-31',
 start_date=case when child_id='10000000-0000-0000-0000-000000000001' then date '2090-01-01' else date '2090-02-02' end;
insert into payments(id,child_id,ref_id,amount,type,status,concept_code,covered_month,due_date,description)
 select gen_random_uuid(),m.child_id,m.id,75,'academy','pending','monthly',to_char(d,'YYYY-MM'),greatest(d::date,m.start_date),'Cuota'
 from academy_memberships m cross join lateral generate_series(date_trunc('month',m.start_date),m.end_date,interval '1 month') d;

\ir test-parent-payment-choice.sql
savepoint siblings;
do $$
declare
 owner uuid:='00000000-0000-0000-0000-000000000002';
 guardian uuid:='20000000-0000-0000-0000-000000000001';
 rid uuid; a billing_request_attempts; digest text; n int; amt bigint;
begin
 select md5(string_agg(to_jsonb(p)::text,'' order by id)) into digest from payments p;
 -- Previous individual links expired without a checkout.
 insert into billing_requests(id,child_id,guardian_id,created_by,kind,mode,title,total_cents,expires_at)
  select gen_random_uuid(), child_id,guardian,owner,'subscription','test','Expired individual request',
   sum(amount*100)::bigint,now()-interval '1 day' from payments group by child_id;
 insert into billing_request_items(request_id,payment_id,position,amount_cents,due_date,snapshot,phase)
  select r.id,p.id,row_number() over(partition by r.id order by p.due_date), (p.amount*100)::bigint,
   p.due_date,jsonb_build_object('type','academy','child_id',p.child_id),'recurring'
  from billing_requests r join payments p on p.child_id=r.child_id where r.title='Expired individual request';
 rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
 if rid is null or (select total_cents from billing_requests where id=rid)<>67500
    or (select count(*) from billing_request_items where request_id=rid)<>9
    or exists(select from billing_request_items i join payments p on p.id=i.payment_id where i.request_id=rid
     and (i.phase<>'recurring' or i.due_date<>date_trunc('month',p.due_date)::date+1 or (i.snapshot->>'due_date')::date<>p.due_date))
 then raise exception 'Wrong family calendar or lost original due date'; end if;
 if (prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid is distinct from rid then raise exception 'Duplicate family request';end if;
 a:=reserve_billing_request(rid,owner,'test',67500);
 update billing_request_attempts set subscription_id='sub_family_test', state='active' where id=a.id;
 for n in 1..5 loop
  amt:=case when n=1 then 7500 else 15000 end;
  perform collect_billing_request(a.id,'inv_test_'||n,null,'sub_family_test',false,amt,make_date(2090,n,2));
  perform collect_billing_request(a.id,'inv_test_'||n,null,'sub_family_test',false,amt,make_date(2090,n,2));
 end loop;
 if (select count(*) from billing_request_collections where attempt_id=a.id)<>9
    or (select state from billing_requests where id=rid)<>'completed' then raise exception 'Incorrect allocation';end if;
 if digest is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from payments p) then raise exception 'Receipt mutation';end if;
end $$;
rollback to savepoint siblings;

do $$
declare
 owner uuid:='00000000-0000-0000-0000-000000000002';
 guardian uuid:='20000000-0000-0000-0000-000000000001';
 second_id uuid:='50000000-0000-0000-0000-000000000002';
 rid uuid; d int; expected numeric; a billing_request_attempts;
begin
 begin
  update academy_memberships set history_review_required=true where id=second_id;
  rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
  if rid is null or (select total_cents from billing_requests where id=rid)<>37500
   then raise exception 'Included an unreviewed sibling';end if;
  raise sqlstate 'ZX001';
 exception when sqlstate 'ZX001' then null;
 end;
 for d in 5..28 loop
  begin
   expected:=case when d<=7 then 75 when d<=15 then 56.25 when d<=22 then 37.5 else 18.75 end;
   update academy_memberships set start_date=make_date(2090,2,d) where id=second_id;
   update payments set due_date=make_date(2090,2,d),amount=expected where ref_id=second_id and covered_month='2090-02';
   rid:=(prepare_parent_monthly_billing(owner,guardian,'test')->>'requestId')::uuid;
   if rid is null or (select count(*) from billing_request_items where request_id=rid and phase='initial')<>(case when d>5 then 1 else 0 end)
    or exists(select from billing_request_items where request_id=rid and phase='recurring' and extract(day from due_date)<>case when d>5 then 1 else 5 end)
    then raise exception 'Wrong phase for day %',d; end if;
   if d>5 then
    a:=reserve_billing_request(rid,owner,'test',(60000+expected*100)::bigint);
    update billing_request_attempts set session_id='cs_test_late' where id=a.id;
    perform collect_billing_initial(a.id,'cs_test_late',false,(expected*100)::bigint);
    perform collect_billing_initial(a.id,'cs_test_late',false,(expected*100)::bigint);
    if (select count(*) from billing_request_collections where attempt_id=a.id)<>1 then raise exception 'Upfront duplicated';end if;
   end if;
   raise sqlstate 'ZX001'; -- reset the synthetic family for the next boundary
  exception when sqlstate 'ZX001' then null;
  end;
 end loop;
 update payments set due_date='2090-04-04' where ref_id=second_id and covered_month='2090-04';
 begin
  perform prepare_parent_monthly_billing(owner,guardian,'test');
  raise exception 'Unrelated date adjustment accepted';
 exception when others then if sqlerrm not like 'Hay una cuota con un ajuste%' then raise; end if;end;
end $$;
rollback to savepoint family_dates;
