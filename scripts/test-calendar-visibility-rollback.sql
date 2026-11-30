begin;
set local statement_timeout='20s';
create temporary table calendar_expected(user_id uuid, expected uuid[]);
do $$
declare actor record; predicate text; expected uuid[];
begin
 select string_agg('('||qual||')',' OR ') into predicate from pg_policies where schemaname='public' and tablename='calendar_events' and cmd in ('SELECT','ALL');
 for actor in select id from public.profiles where role<>'guardian'
 union select user_id from (select distinct g.user_id from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id where g.user_id is not null order by g.user_id limit 3) sample
 union select g.user_id from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id where cg.child_id in ('a6767b1d-1e56-48ad-bdfd-ca9607d1a139','5ba949d8-81fe-46f5-a723-fbe6004f9e1a') and g.user_id is not null
 union select '00000000-0000-4000-8000-000000000001'::uuid loop
  perform set_config('request.jwt.claim.sub',actor.id::text,true);
  execute 'select coalesce(array_agg(id order by id),array[]::uuid[]) from public.calendar_events where '||predicate into expected;
  insert into calendar_expected values(actor.id,expected);
 end loop;
 perform set_config('academy.payment_digest',(select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p),true);
end $$;
-- Resolve the caller's event IDs once, without recursively expanding the RLS
-- policies on children, teams and memberships for every calendar event.
-- This private, read-only helper retains the existing visibility predicate.
create or replace function private.guardian_calendar_event_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
 with family as materialized (
  select c.id,c.team_id,c.category_id
  from public.guardians g
  join public.child_guardians cg on cg.guardian_id=g.id
  join public.children c on c.id=cg.child_id
  where auth.uid() is not null and g.user_id=(select auth.uid())
 )
 select e.id from public.calendar_events e
 where e.visibility='families' and (
  (e.source_type in ('team','manual') and exists (
   select 1 from family c where
    (e.team_id is not null and private.child_in_academy_team(c.id,e.team_id,(e.start_date at time zone 'Europe/Madrid')::date))
    or (e.team_id is null and (e.category_id=c.category_id or (e.source_type='manual' and e.category_id is null)))
  ))
  or (e.source_type='campus' and exists (
   select 1 from public.campus_enrollments ce join family c on c.id=ce.child_id
   where ce.campus_id=e.source_id and ce.status<>'cancelled'
  ))
  or (e.source_type='tournament' and exists (
   select 1 from public.tournament_players tp join family c on c.id=tp.child_id
   where tp.tournament_id=e.source_id and tp.status<>'cancelled'
  ))
  or (e.source_type='tournament' and exists (
   select 1 from public.tournament_teams tt join family c on c.team_id=tt.team_id
   where tt.tournament_id=e.source_id and tt.status<>'cancelled'
  ))
 );
$$;
revoke all on function private.guardian_calendar_event_ids() from public,anon;
grant execute on function private.guardian_calendar_event_ids() to authenticated;

alter policy calendar_guardian_visible_read on public.calendar_events
 using (id in (select private.guardian_calendar_event_ids()));

alter policy calendar_operations_manage on public.calendar_events
 using ((select public.has_role(array['admin','staff'])))
 with check ((select public.has_role(array['admin','staff'])));

-- CASE prevents irrelevant coach policy expansion for family accounts.
alter policy calendar_coach_assigned_read on public.calendar_events
 using (case when (select public.has_role(array['coach'])) then
  worker_id=(select public.current_worker_id()) or exists (
   select 1 from public.calendar_event_workers cew
   where cew.event_id=calendar_events.id and cew.worker_id=(select public.current_worker_id())
  ) else false end);
do $$
declare actor record; actual uuid[]; started timestamptz; elapsed numeric; max_ms numeric=0; tested int=0;
begin
 for actor in select * from calendar_expected loop
  perform set_config('request.jwt.claim.sub',actor.user_id::text,true);
  execute 'set local role authenticated';
  started:=clock_timestamp();
  select coalesce(array_agg(id order by id),array[]::uuid[]) into actual from public.calendar_events;
  elapsed:=extract(epoch from clock_timestamp()-started)*1000;
  execute 'reset role';
  if actual is distinct from actor.expected then raise exception 'Visibility mismatch for %: expected %, actual %',actor.user_id,cardinality(actor.expected),cardinality(actual); end if;
  max_ms:=greatest(max_ms,elapsed);tested:=tested+1;
 end loop;
 if current_setting('academy.payment_digest') is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p) then raise exception 'Payments changed'; end if;
 perform set_config('academy.calendar_test',jsonb_build_object('users_tested',tested,'max_query_ms',max_ms,'payments_unchanged',true)::text,true);
end $$;
select current_setting('academy.calendar_test')::jsonb as result;
rollback;
