import { requireRole } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripeCheckoutMode } from '@/lib/stripe-availability'
import { z } from 'zod'

// Creates a review link only. Card details and consent remain in Stripe Checkout.
export async function POST(request: Request) {
    const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
    if (request.headers.get('origin') !== new URL(request.url).origin) return reply({ error: 'Origen no permitido' }, 403)
    try {
        const { user } = await requireRole(['guardian'])
        if (!user.email_confirmed_at) return reply({ error: 'Confirma tu correo antes de añadir la tarjeta.' }, 403)
        const body = await request.text()
        if (body.length > 500) return reply({ error: 'Solicitud no válida' }, 400)
        const parsed = z.union([
            z.object({ discardPreview: z.string().uuid() }).strict(),
            z.object({
                guardianId: z.string().uuid(),
                children: z.array(z.string().uuid()).min(1).max(12).optional(),
                day: z.number().int().min(1).max(5).optional(),
            }).refine(v => (v.day === undefined || (v.children?.length ?? 0) > 1)
                && (!v.children || new Set(v.children).size === v.children.length))
        ]).safeParse(JSON.parse(body))
        if (!parsed.success) return reply({ error: 'Solicitud no válida' }, 400)
        const mode = await stripeCheckoutMode()
        if (!mode || (mode === 'live' && process.env.STRIPE_RECURRING_PAYMENTS_ENABLED !== 'true')) return reply({ error: 'La autorización de mensualidades no está disponible ahora. Inténtalo más tarde.' }, 409)
        const db = createAdminClient()
        if ('discardPreview' in parsed.data) {
            const { data, error } = await db.rpc('discard_parent_monthly_preview', {
                owner_input: user.id, request_input: parsed.data.discardPreview, mode_input: mode
            })
            if (error || data !== true) return reply({ error: 'Esta revisión ya no puede modificarse. Vuelve a Pagos para consultar su estado.' }, 409)
            return reply({ discarded: true })
        }
        const { guardianId, children, day } = parsed.data
        const base = { owner_input: user.id, guardian_input: guardianId, mode_input: mode }
        const { data, error } = children
            ? await db.rpc('prepare_parent_monthly_choice', { ...base, children_input: children, day_input: day ?? null })
            : await db.rpc('prepare_parent_monthly_billing', base)
        if (data?.status === 'selection_changed') return reply({ error: 'Han cambiado las cuotas disponibles. Actualiza Pagos y revisa las autorizaciones pendientes.' }, 409)
        if (error) return reply({ error: 'Alguna cuota tiene un ajuste, un pago en curso o un calendario que necesita revisión. Contacta con Academy; no se ha iniciado ningún cobro.' }, 409)
        if (!data?.requestId) return reply({ error: 'No hay mensualidades pendientes disponibles para autorizar. Revisa los pagos y las autorizaciones que ya aparecen en esta página.' }, 409)
        return reply({ url: `/portal/pagos/solicitud/${data.requestId}` })
    } catch {
        return reply({ error: 'No se pudo abrir la autorización. Inicia sesión con tu cuenta familiar y vuelve a intentarlo.' }, 403)
    }
}
