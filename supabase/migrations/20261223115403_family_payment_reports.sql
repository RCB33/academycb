-- A report is an assertion by a guardian, never a financial allocation.
create table public.family_payment_reports (
 id uuid primary key default gen_random_uuid(),
 payment_id uuid not null references public.payments(id),
 payment_version timestamptz not null,
 child_id uuid not null references public.children(id),
 reporter_id uuid not null references public.profiles(id),
 reported_at timestamptz not null default clock_timestamp(),
 amount numeric(12,2) not null check(amount>0),
 method text not null check(method in ('cash','transfer','bizum','wise','external_card')),
 paid_date date not null,
 note text not null default '' check(length(note)<=500),
 proof_path text,
 state text not null default 'pending' check(state in ('pending','approved','rejected')),
 reviewer_id uuid references public.profiles(id),
 reviewed_at timestamptz,
 reason text check(length(reason)<=500),
 batch_id uuid unique references public.manual_collection_batches(id) deferrable initially deferred,
 verified_method text check(verified_method in ('cash','transfer','bizum','wise','external_card')),
 verified_amount numeric(12,2),
 verified_date date,
 check ((state='pending')=(reviewer_id is null) and (state='pending')=(reviewed_at is null)
   and (state='approved')=(batch_id is not null))
);
create unique index family_payment_one_open on public.family_payment_reports(payment_id) where state='pending';
create index family_payment_history on public.family_payment_reports(payment_id,reported_at desc);
create index family_payment_queue on public.family_payment_reports(state,reported_at desc);
create index family_payment_reporter on public.family_payment_reports(reporter_id);
create index family_payment_reviewer on public.family_payment_reports(reviewer_id);
create index family_payment_child on public.family_payment_reports(child_id);
alter table public.family_payment_reports enable row level security;
revoke all on public.family_payment_reports from public,anon,authenticated;
grant select on public.family_payment_reports to authenticated;
create policy finance_read_reports on public.family_payment_reports for select to authenticated
 using ((select public.has_role(array['admin','finance'])));
-- Server-only proof storage. No public object policies or public URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('family-payment-reports','family-payment-reports',false,3145728,array['application/pdf','image/jpeg','image/png']);

create function private.report_online_busy(p public.payments)
returns boolean language sql stable set search_path='' as $$
 select p.stripe_invoice_id is not null or p.stripe_payment_intent_id is not null
 or exists(select 1 from public.receipt_checkout_attempts a where a.payment_id=p.id and a.mode='live' and a.state in ('creating','open','paid'))
 or exists(select 1 from public.academy_checkout_contracts c where c.membership_id=p.ref_id and c.mode='live' and c.state not in ('expired','cancelled'))
 or exists(select 1 from public.billing_request_items i join public.billing_requests r on r.id=i.request_id
   where i.payment_id=p.id and r.mode='live' and (r.state in ('processing','active','cancelling')
   or exists(select 1 from public.billing_request_attempts a where a.request_id=r.id and a.state not in ('expired','cancelled'))));
$$;
revoke all on function private.report_online_busy(public.payments) from public,anon,authenticated;

-- Only the minimum status is shared with another guardian of the same child.
create function private.family_report_status()
returns table(payment_id uuid, state text, reason text, amount numeric, method text, paid_date date, busy boolean, child_id uuid, due boolean)
language sql stable security definer set search_path='' as $$
 select p.id,r.state,case when r.reporter_id=auth.uid() and r.state='rejected' then r.reason end,
 r.amount,r.method,r.paid_date,private.report_online_busy(p),p.child_id,
 p.due_date <= (now() at time zone 'Europe/Madrid')::date and p.amount>0
 from public.payments p join public.children c on c.id=p.child_id and c.archived_at is null
 left join lateral (select * from public.family_payment_reports f where f.payment_id=p.id and f.child_id=p.child_id
   order by f.reported_at desc limit 1) r on true
 where (select public.has_role(array['guardian'])) and public.is_guardian_of(p.child_id)
 and p.type in ('academy','campus','tournament','other') and p.status in ('pending','failed');
$$;
create function public.family_report_status()
returns table(payment_id uuid, state text, reason text, amount numeric, method text, paid_date date, busy boolean, child_id uuid, due boolean)
language sql stable security invoker set search_path='' as $$select * from private.family_report_status()$$;

-- Recheck version, ownership and money after acquiring the receipt lock.
create function private.submit_family_payment_report(receipt uuid, version_input timestamptz, amount_input numeric,
 method_input text, date_input date, note_input text, proof_input text)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.payments%rowtype; result uuid; remaining numeric;
begin
 if not public.has_role(array['guardian']) then raise exception 'Sin permiso'; end if;
 select * into p from public.payments where id=receipt and public.is_guardian_of(child_id) for update;
 if not found or p.type not in ('academy','campus','tournament','other') or p.status not in ('pending','failed')
    or not exists(select 1 from public.children where id=p.child_id and archived_at is null)
    or p.updated_at is distinct from version_input or version_input is null then raise exception 'Recibo no disponible o modificado. Actualiza Pagos.'; end if;
 if exists(select 1 from public.family_payment_reports where payment_id=receipt and state='pending') then
    raise exception 'Ya hay un aviso en revisión para este recibo. No repitas el pago.'; end if;
 if private.report_online_busy(p) then raise exception 'Hay un cobro con tarjeta en curso o vinculado. Consulta con Secretaría antes de pagar.'; end if;
 if exists(select 1 from public.payment_reminder_deliveries where payment_id=receipt and status='sending' and created_at>now()-interval '2 minutes')
    then raise exception 'Se está procesando un aviso. Inténtalo en dos minutos.'; end if;
 select p.amount-coalesce(sum(amount),0) into remaining from public.manual_receipt_allocations where payment_id=receipt and voided_at is null;
 if amount_input is null or remaining is null or amount_input<=0 or amount_input>remaining or amount_input<>round(amount_input,2)
    or date_input is null or date_input>(now() at time zone 'Europe/Madrid')::date then raise exception 'Revisa la fecha y el saldo pendiente.'; end if;
 if proof_input is not null and (proof_input !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](pdf|jpg|png)$' or split_part(proof_input,'/',1)<>auth.uid()::text
    or not exists(select 1 from storage.objects where bucket_id='family-payment-reports' and name=proof_input))
    then raise exception 'Justificante no disponible.'; end if;
 if exists(select 1 from public.manual_receipt_allocations a where a.payment_id=receipt and a.voided_at is null
    and a.paid_date=date_input and a.amount=amount_input and a.method=case when method_input='wise' then 'transfer' else method_input end)
    then raise exception 'Ya consta un abono igual. Consulta con Secretaría antes de repetirlo.'; end if;
 insert into public.family_payment_reports(payment_id,payment_version,child_id,reporter_id,amount,method,paid_date,note,proof_path)
 values(receipt,p.updated_at,p.child_id,auth.uid(),amount_input,method_input,date_input,trim(coalesce(note_input,'')),proof_input)
 returning id into result;
 return result;
end $$;
create function public.submit_family_payment_report(receipt uuid, version_input timestamptz, amount_input numeric,
 method_input text, date_input date, note_input text, proof_input text)
returns uuid language sql security invoker set search_path='' as $$
 select private.submit_family_payment_report(receipt,version_input,amount_input,method_input,date_input,note_input,proof_input)
$$;

create function private.review_family_payment_report(report_input uuid, approve boolean, amount_input numeric,
 method_input text, date_input date, reason_input text)
returns text language plpgsql security definer set search_path='' set timezone='Europe/Madrid' as $$
declare r public.family_payment_reports%rowtype; p public.payments%rowtype; batch uuid; actual_method text;
begin
 if not public.has_role(array['admin','finance']) or approve is null then raise exception 'Sin permiso'; end if;
 select * into p from public.payments where id=(select payment_id from public.family_payment_reports where id=report_input) for update;
 select * into r from public.family_payment_reports where id=report_input for update;
 if not found or r.state<>'pending' then raise exception 'Este aviso ya no está pendiente. Actualiza la lista.'; end if;
 if r.reporter_id=auth.uid() then raise exception 'No puedes revisar tu propio aviso.'; end if;
 if (not approve or (amount_input,method_input,date_input) is distinct from (r.amount,r.method,r.paid_date))
    and length(trim(coalesce(reason_input,'')))<3 then raise exception 'Indica el motivo del rechazo o la corrección.'; end if;
 if not approve then
   update public.family_payment_reports set state='rejected',reviewed_at=clock_timestamp(),reviewer_id=auth.uid(),reason=trim(reason_input)
   where id=r.id;
   return 'rejected';
 end if;
 if method_input is null or method_input not in ('cash','transfer','bizum','wise','external_card') or
    amount_input is null or amount_input<=0 or amount_input<>round(amount_input,2) then raise exception 'Revisa el importe y el método.'; end if;
 if p.updated_at is distinct from r.payment_version or p.child_id is distinct from r.child_id or p.status not in ('pending','failed')
    or not exists(select 1 from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id
      join public.children c on c.id=cg.child_id where cg.child_id=p.child_id and g.user_id=r.reporter_id and c.archived_at is null)
    then raise exception 'El recibo o el tutor ha cambiado. Revisa el historial antes de resolver el aviso.'; end if;
 if private.report_online_busy(p) then raise exception 'Hay un cobro con tarjeta vinculado. Revisa antes de confirmar.'; end if;
 actual_method:=case when method_input='wise' then 'transfer' else method_input end;
 if exists(select 1 from public.manual_receipt_allocations a where a.payment_id=p.id and a.voided_at is null
    and a.paid_date=date_input and a.amount=amount_input and a.method=actual_method)
    then raise exception 'Ya consta un abono igual. Revisa el historial.'; end if;
 -- This change and the allocation commit together. Any error restores the pending report.
 batch:=gen_random_uuid();
 update public.family_payment_reports set state='approved',reviewed_at=clock_timestamp(),reviewer_id=auth.uid(),
    reason=nullif(trim(reason_input),''),batch_id=batch,verified_amount=amount_input,verified_method=method_input,verified_date=date_input where id=r.id;
 perform public.collect_manual_batch(batch,jsonb_build_array(jsonb_build_object('id',p.id,'version',p.updated_at,'amount',amount_input)),
    amount_input,date_input,actual_method,'Aviso familiar '||r.id::text||case when method_input='wise' then ' · Wise' else '' end);
 return 'approved';
end $$;
create function public.review_family_payment_report(report_input uuid, approve boolean, amount_input numeric,
 method_input text, date_input date, reason_input text)
returns text language sql security invoker set search_path='' as $$
 select private.review_family_payment_report(report_input,approve,amount_input,method_input,date_input,reason_input)
$$;

do $$
declare sig text;
begin
 foreach sig in array array['family_report_status()', 'submit_family_payment_report(uuid,timestamptz,numeric,text,date,text,text)',
   'review_family_payment_report(uuid,boolean,numeric,text,date,text)'] loop
   execute 'revoke all on function public.'||sig||',private.'||sig||' from public,anon';
   execute 'grant execute on function public.'||sig||',private.'||sig||' to authenticated';
 end loop;
end $$;

-- Serialize new collection paths and reminders against the same locked receipts.
-- Never interrupt a provider confirmation, cancellation, refund or webhook.
create function private.guard_family_payment_review()
returns trigger language plpgsql security definer set search_path='' as $$
declare ids uuid[];
begin
 if tg_table_name='academy_checkout_contracts' then
   if new.mode<>'live' then return new; end if;
   select array_agg(id) into ids from public.payments where ref_id=new.membership_id and type='academy';
 elsif tg_table_name='billing_request_attempts' then
   select array_agg(i.payment_id) into ids from public.billing_request_items i join public.billing_requests b on i.request_id=b.id
     where b.id=new.request_id and b.mode='live';
 else
   if tg_table_name='receipt_checkout_attempts' then
     if new.mode<>'live' then return new; end if;
   end if;
   ids:=array[new.payment_id];
 end if;
 if ids is null then return new; end if;
 perform 1 from public.payments where id=any(ids) order by id for update;
 if exists(select 1 from public.family_payment_reports where payment_id=any(ids) and state='pending') then
    raise exception 'Pago comunicado por la familia. Espera la revisión en Finanzas antes de repetir el cobro o el aviso.';
 end if;
 return new;
end $$;
revoke all on function private.guard_family_payment_review() from public,anon,authenticated;
create trigger report_guard before insert on public.manual_receipt_allocations for each row execute function private.guard_family_payment_review();
create trigger report_guard before insert on public.receipt_checkout_attempts for each row execute function private.guard_family_payment_review();
create trigger report_guard before insert on public.billing_request_items for each row execute function private.guard_family_payment_review();
create trigger report_guard before insert on public.billing_request_attempts for each row execute function private.guard_family_payment_review();
create trigger report_guard before insert on public.academy_checkout_contracts for each row execute function private.guard_family_payment_review();
create trigger report_guard before insert or update of status on public.payment_reminder_deliveries
 for each row when (new.status='sending') execute function private.guard_family_payment_review();
