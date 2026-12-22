-- Only for the disposable two-sibling fixture in test-family-monthly-start-dates.
savepoint parent_choice;
do $$
declare
 owner uuid:='00000000-0000-0000-0000-000000000002';
 guardian uuid:='20000000-0000-0000-0000-000000000001';
 first_id uuid:='10000000-0000-0000-0000-000000000001';
 second_id uuid:='10000000-0000-0000-0000-000000000002';
 both_ids uuid[]:=array[first_id,second_id];
 rid uuid; r2 uuid; d int; before_digest text;
begin
 if has_function_privilege('authenticated','public.prepare_parent_monthly_choice(uuid,uuid,text,uuid[],integer)','execute')
 or has_function_privilege('anon','public.discard_parent_monthly_preview(uuid,uuid,text)','execute')
 then raise exception 'Direct access to service RPC'; end if;
 select md5(string_agg(to_jsonb(p)::text,'' order by id)) into before_digest from payments p;
 foreach d in array array[0,6] loop
  begin
   perform prepare_parent_monthly_choice(owner,guardian,'test',both_ids,d);
   raise exception 'Bad date accepted';
  exception when others then if sqlerrm<>'Día de cargo no válido' then raise; end if;end;
 end loop;
 begin
  perform prepare_parent_monthly_choice(owner,guardian,'test',array[gen_random_uuid()],null);
  raise exception 'Foreign child accepted';
 exception when others then if sqlerrm<>'Selección no disponible' then raise;end if;end;
 for d in 1..5 loop
  rid:=(prepare_parent_monthly_choice(owner,guardian,'test',both_ids,d)->>'requestId')::uuid;
  if rid is null or (select total_cents from billing_requests where id=rid)<>67500
    or exists(select from billing_request_items where request_id=rid and (phase<>'recurring' or extract(day from due_date)<>d))
    then raise exception 'Wrong grouped day %',d; end if;
  if prepare_parent_monthly_choice(owner,guardian,'test',both_ids,d)->>'status' is distinct from 'selection_changed'
    then raise exception 'Stale selection reused'; end if;
  if discard_parent_monthly_preview(gen_random_uuid(),rid,'test') or discard_parent_monthly_preview(owner,rid,'live')
    or not discard_parent_monthly_preview(owner,rid,'test') then raise exception 'Wrong preview permissions';end if;
  begin
   perform reserve_billing_request(rid,owner,'test',67500);
   raise exception 'Cancelled preview accepted';
  exception when others then if sqlerrm='Cancelled preview accepted' then raise;end if;end;
 end loop;
 rid:=(prepare_parent_monthly_choice(owner,guardian,'test',array[first_id],null)->>'requestId')::uuid;
 if prepare_parent_monthly_choice(owner,guardian,'test',both_ids,2)->>'status' is distinct from 'selection_changed'
 then raise exception 'Partial group created'; end if;
 r2:=(prepare_parent_monthly_choice(owner,guardian,'test',array[second_id],null)->>'requestId')::uuid;
 if rid is null or r2 is null or r2=rid or (select total_cents from billing_requests where id=rid)<>37500
  or (select total_cents from billing_requests where id=r2)<>30000
  or exists(select from billing_request_items where request_id in (rid,r2) and
      extract(day from due_date)<>case when request_id=rid then 1 else 2 end)
  or (select count(distinct payment_id) from billing_request_items where request_id in (rid,r2))<>9
  then raise exception 'Independent requests incorrect';end if;
 perform reserve_billing_request(rid,owner,'test',37500);
 perform reserve_billing_request(r2,owner,'test',30000);
 if discard_parent_monthly_preview(owner,rid,'test') then raise exception 'Reserved request released'; end if;
 if before_digest is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from payments p)
 then raise exception 'Changed receipts'; end if;
end $$;
rollback to savepoint parent_choice;

savepoint five_ten;
do $$
declare
 owner uuid:='00000000-0000-0000-0000-000000000002';
 guardian uuid:='20000000-0000-0000-0000-000000000001';
 kids uuid[]; rid uuid;
begin
 select array_agg(child_id order by child_id) into kids from academy_memberships;
 delete from payments where covered_month='2090-01';
 update academy_memberships set start_date=case when child_id=kids[1] then date '2090-02-05' else date '2090-02-10' end;
 update payments p set due_date=m.start_date,amount=case when p.child_id=kids[1] then 75 else 56.25 end
 from academy_memberships m where p.ref_id=m.id and p.covered_month='2090-02';
 rid:=(prepare_parent_monthly_choice(owner,guardian,'test',kids,5)->>'requestId')::uuid;
 if rid is null or (select sum(amount_cents) from billing_request_items where request_id=rid and phase='initial') is distinct from 5625::numeric
    or (select sum(amount_cents) from billing_request_items where request_id=rid and due_date='2090-02-05') is distinct from 7500::numeric
    or (select count(*) from (select due_date from billing_request_items where request_id=rid and due_date>='2090-03-01' and extract(day from due_date)=5 group by due_date having sum(amount_cents)=15000) q)<>3
 then raise exception 'Day 5 and 10 proration or duplicate';end if;
end $$;
rollback to savepoint five_ten;
