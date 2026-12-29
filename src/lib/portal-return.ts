import { billingReturnPath } from '@/lib/billing-request'
import { wallReturnPath } from '@/lib/community-social'
export function portalReturnPath(value: string | null) {
    if (value === '/portal/pagos') return value
    return billingReturnPath(value) || wallReturnPath(value)
}

export function registrationReturnPath(value: string | null) {
    if (!value) return null
    if (value === '/inscripcion?verified=1' || /^\/torneos\/[a-z0-9-]+\/inscripcion$/.test(value)) return value
    return /^\/torneos\/inscripcion(?:\?torneo=[a-zA-Z0-9_-]+)?$/.test(value) ? value : null
}
