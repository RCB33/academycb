-- Admin-only provisional terms. The original application, receipt ledger and outbox are untouched.
CREATE TABLE private.academy_review_drafts (
 request_id uuid PRIMARY KEY REFERENCES public.enrollment_requests(id) ON DELETE CASCADE,
 input jsonb NOT NULL CHECK (jsonb_typeof(input)='object'),
 saved_at timestamptz NOT NULL DEFAULT now(),
 saved_by uuid NOT NULL
);
ALTER TABLE private.academy_review_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.academy_review_drafts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON private.academy_review_drafts TO authenticated,service_role;
CREATE POLICY academy_review_draft_admin ON private.academy_review_drafts FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DO $guard$ BEGIN
 IF md5(pg_get_functiondef('public.academy_request_review_context(uuid)'::regprocedure)) <> '3748ea85ab18bfa708b3154c76d8fee9' THEN RAISE EXCEPTION 'Unexpected review context definition'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.academy_request_review_context(request_uuid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.enrollment_requests%rowtype; tutor uuid; child uuid; matches integer;
 identity jsonb; fee_exempt boolean; plus_recorded boolean; context jsonb;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Solo administración puede revisar plazas'; end if;
 select * into strict r from public.enrollment_requests where id=request_uuid;
 if r.service<>'academy' or r.academy_details is null then raise exception 'Esta solicitud no tiene un plan de Academia para revisar'; end if;
 identity:=public.enrollment_identity_context(request_uuid);
 tutor:=(identity->>'guardian_id')::uuid;child:=(identity->>'child_id')::uuid;
 fee_exempt:=exists(select 1 from public.academy_memberships where child_id=child)
  or exists(select 1 from public.payments where child_id=child and concept_code='registration' and status not in ('cancelled','refunded'));
 plus_recorded:=exists(select 1 from public.payments where child_id=child and concept_code='plus' and status not in ('cancelled','refunded')
  and (due_date is null or due_date between (r.academy_details->'plan'->>'season_start')::date and (r.academy_details->'plan'->>'season_end')::date));
 context:=jsonb_build_object('request',jsonb_build_object('id',r.id,'child_name',r.child_name,'guardian_name',r.guardian_name,'email',r.email,'phone',r.phone,'status',r.status,'notes',r.notes,'created_at',r.created_at,'academy_details',r.academy_details),
  'identity',identity,'child_id',child,'fee_exempt',fee_exempt,'plus_recorded',plus_recorded,
  'review_draft',(select jsonb_build_object('input',d.input,'saved_at',d.saved_at) from private.academy_review_drafts d where d.request_id=request_uuid));
 if context->'review_draft'='null'::jsonb then context:=context-'review_draft';end if;
 return context||jsonb_build_object('revision',md5(to_jsonb(r)::text||context::text));
end $function$;

CREATE FUNCTION public.save_academy_review_draft(request_uuid uuid, revision_input text, draft_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $function$
DECLARE r public.enrollment_requests%rowtype; ctx jsonb; starts date; ends date; price numeric; reason text; paid jsonb; item jsonb; choice text; draft jsonb; today date:=(now() at time zone 'Europe/Madrid')::date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administración puede guardar revisiones'; END IF;
 SELECT * INTO STRICT r FROM public.enrollment_requests WHERE id=request_uuid FOR UPDATE;
 IF r.service<>'academy' OR r.academy_details IS NULL OR r.status NOT IN ('new','contacted','interested') THEN RAISE EXCEPTION 'Solicitud cerrada o no disponible para revisar'; END IF;
 ctx:=public.academy_request_review_context(request_uuid);
 IF revision_input IS NULL OR revision_input IS DISTINCT FROM ctx->>'revision' THEN RAISE EXCEPTION 'La solicitud o la revisión ha cambiado. Actualiza antes de guardar'; END IF;
 IF jsonb_typeof(draft_input) IS DISTINCT FROM 'object' OR length(draft_input::text)>16000 OR jsonb_typeof(draft_input->'chargeEnrollment') IS DISTINCT FROM 'boolean' OR jsonb_typeof(draft_input->'chargePlus') IS DISTINCT FROM 'boolean' OR jsonb_typeof(draft_input->'monthlyPrice') IS DISTINCT FROM 'number' OR jsonb_typeof(draft_input->'priceReason') IS DISTINCT FROM 'string' OR jsonb_typeof(draft_input->'paidMonths') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Revisa los campos del borrador'; END IF;
 starts:=(draft_input->>'startDate')::date; ends:=(r.academy_details->'plan'->>'season_end')::date;
 price:=(draft_input->>'monthlyPrice')::numeric; reason:=draft_input->>'priceReason'; paid:=draft_input->'paidMonths'; choice:=draft_input->>'paymentChoice';
 IF starts IS NULL OR to_char(starts,'YYYY-MM-DD') IS DISTINCT FROM draft_input->>'startDate' OR starts<(r.academy_details->'plan'->>'season_start')::date OR starts>ends OR price IS NULL OR price<=0 OR price>10000 OR price<>round(price,2) OR length(reason)>500 OR choice IS NULL OR choice NOT IN ('cash','monthly_card') OR jsonb_array_length(paid)>12 THEN RAISE EXCEPTION 'Revisa la fecha, la cuota y la forma de pago'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(paid) x GROUP BY x->>'month' HAVING count(*)>1) THEN RAISE EXCEPTION 'No repitas un mes';END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(paid) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR coalesce(item->>'month','') !~ '^\d{4}-(0[1-9]|1[0-2])$' OR item->>'month'<to_char(starts,'YYYY-MM') OR item->>'month'>least(to_char(ends,'YYYY-MM'),to_char(today,'YYYY-MM')) OR jsonb_typeof(item->'paid_date') IS DISTINCT FROM 'string' OR item->>'paid_date' IS NULL OR (item->>'paid_date'<>'' AND (nullif(item->>'paid_date','')::date>today OR to_char(nullif(item->>'paid_date','')::date,'YYYY-MM-DD')<>item->>'paid_date')) THEN RAISE EXCEPTION 'Revisa los meses y fechas anotados'; END IF;
 END LOOP;
 -- Only allow the expected provisional fields. Confirmations are deliberately not persisted.
 SELECT coalesce(jsonb_agg(jsonb_build_object('month',x->>'month','paid_date',x->>'paid_date') ORDER BY x->>'month'),'[]'::jsonb) INTO paid FROM jsonb_array_elements(paid) x;
 draft:=jsonb_build_object('startDate',starts,'monthlyPrice',price,'paymentChoice',choice,'priceReason',reason,'paidMonths',paid,'chargeEnrollment',(draft_input->>'chargeEnrollment')::boolean AND NOT (ctx->>'fee_exempt')::boolean,'chargePlus',(draft_input->>'chargePlus')::boolean AND NOT (ctx->>'plus_recorded')::boolean AND (r.academy_details->'quote'->>'plus')::numeric=50);
 INSERT INTO private.academy_review_drafts(request_id,input,saved_at,saved_by) VALUES(request_uuid,draft,clock_timestamp(),auth.uid()) ON CONFLICT(request_id) DO UPDATE SET input=excluded.input,saved_at=excluded.saved_at,saved_by=excluded.saved_by;
 RETURN public.academy_request_review_context(request_uuid);
END $function$;
REVOKE ALL ON FUNCTION public.save_academy_review_draft(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_academy_review_draft(uuid,text,jsonb) TO authenticated;

-- Provisional data is unnecessary when an application has been accepted or closed.
CREATE FUNCTION private.clear_closed_academy_review_draft() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.status NOT IN ('new','contacted','interested') THEN DELETE FROM private.academy_review_drafts WHERE request_id=NEW.id; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.clear_closed_academy_review_draft() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.clear_closed_academy_review_draft() TO authenticated,service_role;
CREATE TRIGGER academy_review_draft_closed AFTER UPDATE OF status ON public.enrollment_requests FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION private.clear_closed_academy_review_draft();
