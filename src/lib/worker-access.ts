import 'server-only'
import { requireRole } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { WORKER_SECTIONS, type WorkerSection } from '@/lib/roles'

// Read from the database on every request/action: revocations take effect even
// with an existing session. No permissions come from cookies or user_metadata.
export async function requireWorkerAccess(section?: WorkerSection) {
    const actor = await requireRole(['admin', 'section_manager'])
    const admin = createAdminClient()
    if (actor.role === 'admin') return { ...actor, admin, sections: WORKER_SECTIONS.map(s => s.value) }
    const { data: worker, error } = await admin.from('workers')
        .select('access_sections').eq('user_id', actor.user.id).eq('access_enabled', true).single()
    if (error || !worker) throw new Error('Tu acceso de trabajador no está activo.')
    const sections = WORKER_SECTIONS.map(s => s.value).filter(s => worker.access_sections.includes(s))
    if (section && !sections.includes(section)) throw new Error('No tienes permiso para esta sección.')
    return { ...actor, admin, sections }
}

export async function requireTeamWallAccess() {
    const actor = await requireWorkerAccess()
    if (!actor.sections.length) throw new Error('No tienes ninguna sección activa.')
    return actor
}
