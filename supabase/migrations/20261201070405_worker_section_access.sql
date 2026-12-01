-- Section staff never receive financial-table privileges. All employee reads use
-- server-only projections after fresh role + worker + section authorization.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','staff','finance','marketing','guardian','coach','section_manager'));
alter table public.workers add column access_sections text[] not null default '{}';
alter table public.workers add constraint workers_sections_check check (access_sections <@ array['academy','campus','tournaments']::text[]);

-- Sporting validation and nominations are deliberately independent of the
-- tournament_players finance trigger and of registration payment approval.
create table public.tournament_sport_entries (
 id uuid primary key default gen_random_uuid(),
 registration_id uuid unique references public.event_registrations(id) on delete cascade,
 request_id uuid unique references public.enrollment_requests(id) on delete cascade,
 player_id uuid unique references public.tournament_players(id) on delete cascade,
 child_id uuid references public.children(id) on delete cascade,
 tournament_key text,
 status text not null default 'pending' check(status in ('pending','validated','declined')),
 team text not null default '' check(length(team)<=100),
 note text not null default '' check(length(note)<=1500),
 documents_checked boolean not null default false,
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 constraint sport_entry_source check (
  (registration_id is not null and request_id is null and player_id is null and child_id is null and tournament_key is null)
  or (request_id is not null and registration_id is null and player_id is null and child_id is null and tournament_key is null)
  or (child_id is not null and tournament_key is not null and length(tournament_key) between 1 and 80 and registration_id is null and request_id is null and player_id is null)
  or (player_id is not null and registration_id is null and request_id is null and child_id is null and tournament_key is null)
 ),
 unique(child_id,tournament_key)
);
create index tournament_sport_entries_updated_by_idx on public.tournament_sport_entries(updated_by);
alter table public.tournament_sport_entries enable row level security;
revoke all on public.tournament_sport_entries from anon, authenticated;
grant select,insert,update,delete on public.tournament_sport_entries to authenticated, service_role;
create policy sport_entries_admin on public.tournament_sport_entries for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
comment on table public.tournament_sport_entries is 'Internal sporting validation only. Never constitutes parental consent, a paid place, or financial approval.';
