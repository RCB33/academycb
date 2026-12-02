import { requireAdmin } from '@/lib/auth'
import { getExportPlayers } from '@/lib/player-export-data'
import { playerWorkbook } from '@/lib/player-export'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export async function GET() {
  let session
  try { session = await requireAdmin() }
  catch { return Response.json({ error: 'Necesitas acceso de administración general para exportar jugadores.' }, { status: 403, headers }) }
  try {
    const players = await getExportPlayers(session.supabase)
    const bytes = await playerWorkbook(players)
    const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })
    return new Response(new Uint8Array(bytes), { headers: {
      ...headers,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="academy-jugadores-${date}.xlsx"`,
    } })
  } catch {
    return Response.json({ error: 'No se pudo preparar el Excel. Inténtalo de nuevo.' }, { status: 500, headers })
  }
}
