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
