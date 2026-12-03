-- Included inside the disposable parent billing fixture.
set local role service_role;
do $$
declare
 child uuid:='10000000-0000-0000-0000-000000000001';
 guardian uuid:='20000000-0000-0000-0000-000000000001';
 admin_id uuid:='00000000-0000-0000-0000-000000000001';
 owner_id uuid:='00000000-0000-0000-0000-000000000002';
 month_start date:=date_trunc('month',now() at time zone 'Europe/Madrid')::date;
 selected uuid[];
 link_id uuid:=gen_random_uuid();
 attempt public.billing_request_attempts%rowtype;
 digest text;
begin
 insert into payments(id,child_id,amount,type,status,concept_code,covered_month,due_date,description)
 select gen_random_uuid(),child,case when n=-1 then 37.5 else 75 end,'academy',case when n=3 then 'paid' else 'pending' end,'monthly',to_char(d,'YYYY-MM'),d,'Window fixture'
 from generate_series(-2,3) n cross join lateral (select (month_start+make_interval(months=>n)+case when n<=0 then interval '2 days' else interval '0 days' end)::date as d) dates;
 select md5(string_agg(to_jsonb(p)::text,'' order by id)) into digest from payments p;
 select array_agg(id order by due_date) into selected from admin_monthly_receipts(child,'test') where description='Window fixture';
 if cardinality(selected) is distinct from 4 then raise exception 'Wrong payment window'; end if;
 perform create_admin_monthly_link(link_id,admin_id,child,guardian,'test','QA mensual',selected);
 perform create_admin_monthly_link(link_id,admin_id,child,guardian,'test','QA mensual',selected);
 if (select array_agg(phase order by position) from billing_request_items where request_id=link_id) is distinct from array['initial','initial','recurring','recurring'] then raise exception 'Wrong collection phases'; end if;
 if exists(select 1 from admin_monthly_receipts(child,'test') where id=any(selected)) then raise exception 'Outstanding link selectable again'; end if;
 begin
  perform create_admin_monthly_link(gen_random_uuid(),admin_id,child,guardian,'test','QA repeated',selected);
  raise exception 'Overlap accepted';
 exception when raise_exception then if sqlerrm not like 'Alguna cuota%' then raise; end if;
 end;
 attempt:=reserve_billing_request(link_id,owner_id,'test',26250);
 perform bind_billing_checkout(attempt.id,'cs_test_window','https://checkout.stripe.com/test');
 perform collect_billing_initial(attempt.id,'cs_test_window',false,11250);
 perform collect_billing_initial(attempt.id,'cs_test_window',false,11250);
 if (select count(*) from billing_request_collections where attempt_id=attempt.id)<>2 then raise exception 'Wrong initial collections'; end if;
 if digest is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from payments p) then raise exception 'Test modified payments'; end if;
end $$;
reset role;
