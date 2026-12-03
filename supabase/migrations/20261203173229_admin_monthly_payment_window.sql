-- Links prepared by staff can combine immediate and scheduled monthly receipts.
alter table public.billing_requests drop constraint billing_requests_source_check;
alter table public.billing_requests add constraint billing_requests_source_check
 check (source in ('admin','parent_monthly','admin_monthly'));

create function public.admin_monthly_receipts(child_input uuid, mode_input text)
returns table(id uuid, description text, amount numeric, due_date date, covered_month text, phase text)
language sql stable security invoker set search_path='' as $$
 with calendar as (select date_trunc('month',now() at time zone 'Europe/Madrid')::date as first_day)
 select p.id,p.description,p.amount,p.due_date,p.covered_month,
   case when p.due_date<c.first_day+interval '1 month' then 'initial' else 'recurring' end
 from public.payments p cross join calendar c
 where p.child_id=child_input and p.type='academy' and p.concept_code='monthly'
   and p.status in ('pending','failed') and p.amount>=0.50 and p.amount*100=trunc(p.amount*100)
   and p.covered_month=to_char(p.due_date,'YYYY-MM')
   and p.due_date>=c.first_day-interval '1 month'
   and (p.due_date<c.first_day+interval '1 month' or extract(day from p.due_date)=1)
   and not exists(select 1 from public.academy_memberships m where m.id=p.ref_id and m.history_review_required and m.history_reviewed_at is null)
   and not exists(select 1 from public.manual_receipt_allocations a where a.payment_id=p.id)
   and not exists(select 1 from public.receipt_checkout_attempts a where a.payment_id=p.id and a.mode=mode_input and a.state in ('creating','open','paid'))
   and not exists(select 1 from public.academy_checkout_contracts a where a.membership_id=p.ref_id and a.mode=mode_input and a.state not in ('expired','cancelled'))
   and not exists(select 1 from public.billing_request_items i join public.billing_requests r on r.id=i.request_id
     where i.payment_id=p.id and r.mode=mode_input and r.state<>'cancelled'
       and (r.expires_at>now() or r.state in ('processing','active','cancelling','completed')))
 order by p.due_date,p.id
$$;

create function public.create_admin_monthly_link(id_input uuid, actor_input uuid, child_input uuid, guardian_input uuid, mode_input text, title_input text, payments_input uuid[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 previous public.billing_requests%rowtype;
 item record;
 selected_count int:=0;
 future_count int:=0;
 first_due date;
 unit_amount numeric;
 total bigint:=0;
 expiry timestamptz:=now()+interval '7 days';
begin
 if not exists(select 1 from public.profiles where id=actor_input and role in ('admin','finance')) then raise exception 'Sin permisos'; end if;
 if id_input is null or mode_input is null or mode_input not in ('live','test') or coalesce(length(btrim(title_input)),0) not between 2 and 150 or coalesce(cardinality(payments_input),0) not between 1 and 24 then raise exception 'Solicitud no válida'; end if;
 if not exists(select 1 from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id where cg.child_id=child_input and g.id=guardian_input and g.user_id is not null) then raise exception 'Vincula primero la cuenta del tutor al jugador'; end if;
 perform pg_advisory_xact_lock(hashtextextended(child_input::text,2));
 select * into previous from public.billing_requests where id=id_input;
 if found then
  if (previous.created_by,previous.child_id,previous.guardian_id,previous.mode,previous.title,previous.source) is distinct from (actor_input,child_input,guardian_input,mode_input,btrim(title_input),'admin_monthly'::text)
   or (select array_agg(payment_id order by payment_id) from public.billing_request_items where request_id=id_input) is distinct from (select array_agg(x order by x) from unnest(payments_input) x)
  then raise exception 'Identificador ya utilizado'; end if;
  return id_input;
 end if;
 perform 1 from public.payments where id=any(payments_input) order by id for update;
 for item in select * from public.admin_monthly_receipts(child_input,mode_input) where id=any(payments_input) order by due_date,id loop
  if item.phase='recurring' then
   if future_count=0 then first_due:=item.due_date; unit_amount:=item.amount; end if;
   if item.amount<>unit_amount or item.due_date<>(first_due+make_interval(months=>future_count))::date then raise exception 'Selecciona cuotas futuras consecutivas y del mismo importe'; end if;
   future_count:=future_count+1;
  end if;
  selected_count:=selected_count+1;
  total:=total+(item.amount*100)::bigint;
 end loop;
 if selected_count<>cardinality(payments_input) or total>100000000 then raise exception 'Alguna cuota ya no está disponible. Actualiza la lista y revisa sus pagos y enlaces.'; end if;
 if first_due is not null then expiry:=least(expiry,(first_due::timestamp at time zone 'UTC')+interval '10 hours'); end if;
 insert into public.billing_requests(id,child_id,guardian_id,created_by,kind,mode,title,total_cents,expires_at,recipient_email,source)
 select id_input,child_input,guardian_input,actor_input,'subscription',mode_input,btrim(title_input),total,expiry,email,'admin_monthly' from public.guardians where id=guardian_input;
 insert into public.billing_request_items(request_id,payment_id,position,amount_cents,due_date,snapshot,phase)
 select id_input,p.id,row_number() over(order by p.due_date,p.id),(p.amount*100)::bigint,p.due_date,
   jsonb_build_object('amount',p.amount,'description',p.description,'due_date',p.due_date,'child_id',p.child_id,'ref_id',p.ref_id,'type',p.type,'covered_month',p.covered_month),eligible.phase
 from public.admin_monthly_receipts(child_input,mode_input) eligible join public.payments p using(id) where p.id=any(payments_input);
 if (select count(*) from public.billing_request_items where request_id=id_input)<>selected_count then raise exception 'Las cuotas han cambiado. Vuelve a revisar la selección.'; end if;
 return id_input;
end $$;

revoke all on function public.admin_monthly_receipts(uuid,text), public.create_admin_monthly_link(uuid,uuid,uuid,uuid,text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.admin_monthly_receipts(uuid,text), public.create_admin_monthly_link(uuid,uuid,uuid,uuid,text,text,uuid[]) to service_role;
