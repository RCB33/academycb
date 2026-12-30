-- Only new Academy quotes and approvals. Keep receipt history, existing membership
-- snapshots (including full January already agreed), payment schedules and ACLs.
-- Replace specific expressions only on the checked definitions from 20261229142731.
do $migration$
declare
  target record;
  original text;
  updated text;
  start_var text;
  expected text;
  previous text;
begin
  for target in select * from (values
    ('public.accept_academy_request(uuid)'::regprocedure,'db43e44cd91670cb4df5a35e042ce673'),
    ('public.accept_reviewed_academy_request(uuid,date,boolean,text,boolean,jsonb)'::regprocedure,'123b4cc5ff55311bc61a1a0c5f8dee7e'),
    ('public.assign_family_plan_v2(uuid,uuid,uuid,timestamp with time zone,date,integer,numeric,text,boolean,numeric,uuid,uuid)'::regprocedure,'c14adb0faa3becad8a2b3295dfd78f25'),
    ('public.assign_family_plan_v4(uuid,uuid,uuid,timestamp with time zone,date,integer,numeric,text,boolean,numeric,uuid,uuid,text,boolean)'::regprocedure,'be392ab364b9a5a11acc18f42b7ed4fe'),
    ('public.complete_academy_request(uuid,jsonb,boolean,text)'::regprocedure,'1d15b9a148e72b75f187da80e529ced0')
  ) as checked(fn, fingerprint) loop
    original := pg_get_functiondef(target.fn);
    if md5(original) <> target.fingerprint then
      raise exception 'Unexpected definition for %',target.fn;
    end if;
    updated := original;
    if original like '%FUNCTION public.assign_family_plan_v4(%' then
      previous := 'p_january_2027_full_fee IS DISTINCT FROM true';
      expected := 'p_january_2027_full_fee IS DISTINCT FROM (p_start <= date ''2027-01-08'')';
    else
      start_var := case when original like '%FUNCTION public.assign_family_plan_v2(%' then 'p_start' else 'starts' end;
      previous := start_var || '<date ''2027-02-01'' then 100';
      expected := start_var || '<=date ''2027-01-08'' then 100';
      if position(previous in updated)=0 then raise exception 'Missing rate in %',target.fn; end if;
      updated := replace(updated,previous,expected);
      -- Reject stale full-month approvals and keep the preview in sync.
      if original like '%FUNCTION public.accept_reviewed_academy_request(%' then
        previous := $s$payment_review_input->>'january_2027_full_fee' is distinct from 'true'$s$;
        expected := $s$payment_review_input->>'january_2027_full_fee' is distinct from (starts <= date '2027-01-08')::text$s$;
      elsif start_var='p_start' then
        previous := $s$current_setting('academy.january_2027_full_fee',true) is distinct from 'true'$s$;
        expected := $s$current_setting('academy.january_2027_full_fee',true) is distinct from (p_start <= date '2027-01-08')::text$s$;
      elsif original like '%FUNCTION public.complete_academy_request(%' then
        previous := $s$details_input->'quote'->>'percent' is distinct from '100'$s$;
        expected := $s$details_input->'quote'->>'percent' is distinct from (case when extract(day from starts)<=8 then '100' when extract(day from starts)<=15 then '75' when extract(day from starts)<=22 then '50' else '25' end)$s$;
      else
        previous := null; -- accept_academy_request already validates both rate and amount.
      end if;
    end if;
    if previous is not null then
      if position(previous in updated)=0 then raise exception 'Missing preview guard for %',target.fn; end if;
      updated := replace(updated,previous,expected);
    end if;
    if updated=original then raise exception 'No change to %',target.fn; end if;
    execute updated;
  end loop;
end $migration$;
