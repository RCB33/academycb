import 'server-only'
import { adminReadAll } from '@/lib/admin-read-all'
import { operationalLog } from '@/lib/operational-log'

// Calendar availability must not prevent a family from opening a player card.
// Never render partial results as a complete or empty calendar after a failure.
export async function readPortalCalendar<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
    try {
        const { data } = await adminReadAll(page)
        return { data, failed: false }
    } catch {
        operationalLog('portal.calendar_failed', { source: 'portal', status: 503 })
        return { data: [] as T[], failed: true }
    }
}
