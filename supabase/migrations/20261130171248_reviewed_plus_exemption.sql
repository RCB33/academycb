-- Keep four-argument clients working through the default; no receipt updates.
drop function public.accept_reviewed_academy_request(uuid,date,boolean,text);

create or replace function public.accept_reviewed_academy_request(request_uuid uuid, start_date_input date, charge_enrollment_input boolean, revision_input text, charge_plus_input boolean default true)
returns uuid language plpgsql security invoker set search_path='' as $$
declare r public.enrollment_requests%rowtype; context jsonb; d jsonb; q jsonb; remaining jsonb;
 child uuid; starts date; ends date; price numeric; fee numeric; plus numeric; pct integer; first_amount numeric; accepted jsonb;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Solo administración puede aceptar plazas'; end if;
 select * into strict r from public.enrollment_requests where id=request_uuid for update;
 if r.status not in ('new','contacted','interested') then raise exception 'Solicitud cerrada o ya aceptada. No se ha modificado ningún recibo'; end if;
 perform pg_advisory_xact_lock(hashtextextended(lower(btrim(r.email)),46));
 context:=public.academy_request_review_context(request_uuid);
 if context->>'child_id' is not null then perform 1 from public.children where id=(context->>'child_id')::uuid for update; end if;
 context:=public.academy_request_review_context(request_uuid);
 if revision_input is null or revision_input is distinct from context->>'revision' then raise exception 'La solicitud o la ficha ha cambiado. Recarga la revisión antes de aceptar'; end if;
 if start_date_input is null or charge_enrollment_input is null or charge_plus_input is null then raise exception 'Revisa la fecha de incorporación, la matrícula y el Plus'; end if;
 d:=r.academy_details; starts:=start_date_input; ends:=(d->'plan'->>'season_end')::date;
 price:=(d->'plan'->>'price')::numeric;
 if starts<(d->'plan'->>'season_start')::date or starts>ends or ends<current_date or price is null or price<=0 or price>10000 then raise exception 'La incorporación debe estar dentro de la temporada del plan'; end if;
 fee:=case when charge_enrollment_input then coalesce((d->'plan'->>'enrollment_fee')::numeric,(d->'quote'->>'enrollment_fee')::numeric) else 0 end;
 if fee is null or fee<0 or fee>10000 or fee<>round(fee,2) then raise exception 'Matrícula no válida'; end if;
 if charge_enrollment_input and (context->>'fee_exempt')::boolean then raise exception 'El jugador ya tiene historial de Academia o matrícula registrada. No vuelvas a cobrarla'; end if;
 plus:=(d->'quote'->>'plus')::numeric;
 if plus is null or plus not in (0,50) then raise exception 'Plus no válido'; end if;
 if not charge_plus_input or (context->>'plus_recorded')::boolean then plus:=0; end if;
 pct:=case when extract(day from starts)<=7 then 100 when extract(day from starts)<=15 then 75 when extract(day from starts)<=22 then 50 else 25 end;
 first_amount:=round(price*pct/100,2);
 select coalesce(jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'amount',price,'due_date',to_char(m,'YYYY-MM-DD')) order by m),'[]'::jsonb) into remaining
  from generate_series(date_trunc('month',starts)+interval '1 month',date_trunc('month',ends),interval '1 month') m;
 q:=coalesce(d->'quote','{}'::jsonb)||jsonb_build_object('percent',pct,'first_month',first_amount,'monthly_price',price,'enrollment_fee',fee,'plus',plus,'first_total',first_amount+fee+plus,'remaining',remaining,'season_end',ends,'payment_day',1,'follow_up_day',5);
 d:=d||jsonb_build_object('start_date',starts,'quote',q,'admin_review',jsonb_build_object('reviewed_by',auth.uid(),'reviewed_at',now(),'charge_enrollment',charge_enrollment_input,'charge_plus',charge_plus_input,'plus_exemption_reason',case when (d->'quote'->>'plus')::numeric=50 and not charge_plus_input and not (context->>'plus_recorded')::boolean then 'already_paid_confirmed_by_admin' when (context->>'plus_recorded')::boolean then 'already_recorded' else null end,'original_start_date',d->'start_date','original_quote',d->'quote','fee_exempt_from_history',context->'fee_exempt'));
 update public.enrollment_requests set academy_details=d where id=request_uuid;
 child:=public.accept_academy_request(request_uuid);
 select academy_details->'accepted' into accepted from public.enrollment_requests where id=request_uuid;
 if (accepted->>'first_total')::numeric is distinct from first_amount+fee+plus then raise exception 'Los importes han cambiado. Recarga y revisa antes de aceptar'; end if;
 return child;
end $$;

revoke all on function public.accept_reviewed_academy_request(uuid,date,boolean,text,boolean) from public,anon;
grant execute on function public.accept_reviewed_academy_request(uuid,date,boolean,text,boolean) to authenticated;
