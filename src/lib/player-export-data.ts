import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminReadAll } from '@/lib/admin-read-all'
import { isCurrentPlace } from '@/lib/workspace-summary'
import { isCurrentTournamentRegistration } from '@/lib/christmas-tournaments'
import type { ExportPlayer } from '@/lib/player-export'

// Called only after requireAdmin. Keep the caller's RLS session; no service key.
export async function getExportPlayers(db: SupabaseClient): Promise<ExportPlayer[]> {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })
  const [children, members, campuses, tournaments, events] = await Promise.all([
    adminReadAll((f, t) => db.from('children').select('id,full_name,birth_date,birth_year,club_name,club_category,club_division,position,shirt_size,category:categories(name),team:teams(name),contacts:child_guardians(is_primary,relationship,guardian:guardians(full_name,phone,email))').is('archived_at', null).order('id').range(f, t)),
    adminReadAll((f, t) => db.from('academy_memberships').select('child_id,status,end_date').order('id').range(f, t)),
    adminReadAll((f, t) => db.from('campus_enrollments').select('child_id,status,campus:campuses(end_date)').order('id').range(f, t)),
    adminReadAll((f, t) => db.from('tournament_players').select('child_id,status,tournament:tournaments_internal(end_date)').order('id').range(f, t)),
    adminReadAll((f, t) => db.from('event_registrations').select('child_id,status,campaign').order('id').range(f, t)),
  ])
  const one = <T>(value: T | T[] | null) => Array.isArray(value) ? value[0] : value
  const sections = new Map<string, Set<string>>()
  const add = (id: string, section: string) => {
    if (!sections.has(id)) sections.set(id, new Set())
    sections.get(id)!.add(section)
  }
  members.data.filter(r => isCurrentPlace(r.status, r.end_date, today)).forEach(r => add(r.child_id, 'Academia'))
  campuses.data.filter(r => isCurrentPlace(r.status, one(r.campus)?.end_date || null, today)).forEach(r => add(r.child_id, 'Campus'))
  tournaments.data.filter(r => isCurrentPlace(r.status, one(r.tournament)?.end_date || null, today)).forEach(r => add(r.child_id, 'Torneos'))
  events.data.filter(r => isCurrentTournamentRegistration(r.status, r.campaign, today)).forEach(r => add(r.child_id, 'Torneos'))
  return children.data.map(c => ({
    id: c.id, name: c.full_name, birthDate: c.birth_date, birthYear: c.birth_year,
    category: one(c.category)?.name || '', club: c.club_name || '', clubCategory: c.club_category || '',
    division: c.club_division || '', team: one(c.team)?.name || '', position: c.position || '', shirtSize: c.shirt_size || '',
    sections: [...(sections.get(c.id) || [])],
    guardians: c.contacts.flatMap(link => {
      const g = one(link.guardian)
      return g ? [{ name: g.full_name || '', phone: g.phone || '', email: g.email || '', relationship: link.relationship || '', primary: link.is_primary === true }] : []
    }),
  }))
}
