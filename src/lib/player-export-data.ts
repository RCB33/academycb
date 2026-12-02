import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminReadAll } from '@/lib/admin-read-all'
import { isCurrentPlace } from '@/lib/workspace-summary'
import { isCurrentTournamentRegistration } from '@/lib/christmas-tournaments'
import type { ExportPlayer, ExportRequest } from '@/lib/player-export'
import { christmasTournaments, registrationStatuses } from '@/lib/christmas-tournaments'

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

export async function getExportRequests(db: SupabaseClient): Promise<ExportRequest[]> {
  const [requests, events] = await Promise.all([
    adminReadAll((f, t) => db.from('enrollment_requests').select('id,service,activity_name,child_name,birth_date,guardian_name,email,phone,status,created_at,consent_source,linked_child_id,accepted_child_id,campus_club:campus_details->>team,tournament_club:tournament_details->>club').order('id').range(f, t)),
    adminReadAll((f, t) => db.from('event_registrations').select('id,child_id,campaign,details,tournaments,status,created_at').order('id').range(f, t)),
  ])
  const states: Record<string, string> = { new: 'Pendiente', contacted: 'Contactada', interested: 'Interesada', enrolled: 'Inscripción aceptada', lost: 'Descartada' }
  const sections: Record<string, string> = { academy: 'Academia', campus: 'Campus', tournament: 'Torneos' }
  const text = (value: unknown) => typeof value === 'string' ? value : ''
  return [
    ...requests.data.map(r => ({
      id: r.id, source: 'Formulario de inscripción', recordedOrigin: r.consent_source === 'public_enrollment' ? 'Inscripción en la web' : r.consent_source || 'No registrado',
      name: r.child_name, birthDate: r.birth_date, section: sections[r.service] || r.service,
      activity: r.activity_name || '', created: r.created_at, status: states[r.status] || r.status,
      childId: r.accepted_child_id || r.linked_child_id || null,
      linkType: r.accepted_child_id ? 'Vinculado al aceptar' : 'Ficha indicada en solicitud',
      guardian: r.guardian_name, phone: r.phone || '', email: r.email || '', category: '', club: text(r.service === 'campus' ? r.campus_club : r.tournament_club),
    })),
    ...events.data.map(r => ({
      id: r.id, source: 'Formulario de torneos', recordedOrigin: r.campaign === 'christmas-2026' ? 'Torneos Navidad 2026–2027' : r.campaign,
      name: text(r.details?.child_name), birthDate: text(r.details?.birth_date) || null, section: 'Torneos',
      activity: (r.tournaments || []).map((id: string) => christmasTournaments.find(t => t.id === id)?.name || id).join(' · '),
      created: r.created_at, status: registrationStatuses[r.status] || r.status, childId: r.child_id,
      linkType: 'Ficha indicada en solicitud', guardian: text(r.details?.guardian_name),
      phone: text(r.details?.phone), email: text(r.details?.email), category: text(r.details?.category), club: text(r.details?.club),
    })),
  ]
}
