import { requireAdmin } from '@/lib/auth'
import { getExportPlayers, getExportRequests } from '@/lib/player-export-data'
import { playerWorkbook } from '@/lib/player-export'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export async function GET(request?: Request) {
  let session
  try { session = await requireAdmin() }
  catch { return Response.json({ error: 'Necesitas acceso de administración general para exportar jugadores.' }, { status: 403, headers }) }
  try {
    const consolidated = request && new URL(request.url).searchParams.get('include') === 'requests'
    const [players, requests] = await Promise.all([getExportPlayers(session.supabase), consolidated ? getExportRequests(session.supabase) : undefined])
    const bytes = await playerWorkbook(players, new Date(), requests)
    const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })
    return new Response(new Uint8Array(bytes), { headers: {
      ...headers,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="academy-${consolidated ? 'consolidado-web' : 'jugadores'}-${date}.xlsx"`,
    } })
  } catch {
    return Response.json({ error: 'No se pudo preparar el Excel. Inténtalo de nuevo.' }, { status: 500, headers })
  }
}
