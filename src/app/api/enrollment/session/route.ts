import { createHmac, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' }
const headers = { 'Cache-Control': 'private, no-store' }
const guestCookie = 'academy-draft-session'
const handoffCookie = 'academy-draft-verification'
const input = z.discriminatedUnion('action', [
    z.object({ action: z.literal('bind'), email: z.string().trim().email().max(254) }),
    z.object({ action: z.literal('open'), owner: z.string().max(254).nullable(), scope: z.string().min(1).max(200) }),
])

function derive(scope: string) {
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!secret) throw Error('Draft storage unavailable')
    return createHmac('sha256', secret).update('academy-draft:v1:' + scope).digest('base64')
}

export async function GET() {
    const db = await createClient()
    const { data: { user }, error } = await db.auth.getUser()
    if (error && error.name !== 'AuthSessionMissingError') return NextResponse.json({}, { headers, status: 503 })
    return NextResponse.json({ verified: Boolean(user?.email_confirmed_at && user.email) }, { headers })
}

export async function POST(request: NextRequest) {
    const fail = (status: number) => NextResponse.json({}, { status, headers })
    if (request.headers.get('origin') !== request.nextUrl.origin) return fail(403)
    if (!request.headers.get('content-type')?.startsWith('application/json')) return fail(415)
    if (Number(request.headers.get('content-length')) > 1024) return fail(413)
    const raw = await request.text()
    if (Buffer.byteLength(raw) > 1024) return fail(413)
    let payload: unknown
    try { payload = JSON.parse(raw) } catch { return fail(400) }
    const parsed = input.safeParse(payload)
    if (!parsed.success) return fail(400)
    const body = parsed.data
    const db = await createClient()
    const { data: { user }, error } = await db.auth.getUser()
    if (error && error.name !== 'AuthSessionMissingError') return fail(503)
    const value = request.cookies.get(guestCookie)?.value
    const guest = value && /^[a-f0-9]{64}$/.test(value) ? value : undefined
    if (body.action === 'bind') {
        // Only the address used for this browser's verification can inherit the guest draft.
        const response = NextResponse.json({}, { headers })
        if (!user && guest) {
            const expires = Date.now() + 30 * 60_000
            const proof = derive(`bind:${guest}:${expires}:${body.email.toLowerCase()}`)
            response.cookies.set(handoffCookie, `${guest}.${expires}.${proof}`, options)
        }
        return response
    }
    if (!user) {
        if (body.owner !== null) return fail(409)
        const id = guest || randomBytes(32).toString('hex')
        const response = NextResponse.json({ key: derive(`guest:${id}:${body.scope}`) }, { headers })
        if (!guest) response.cookies.set(guestCookie, id, options)
        return response
    }
    if (!user.email_confirmed_at || !user.email || body.owner?.toLowerCase() !== user.email.toLowerCase()) return fail(409)
    const { data } = await db.auth.getClaims()
    if (data?.claims.sub !== user.id || !data.claims.session_id) return fail(409)
    const key = derive(`member:${user.id}:${data.claims.session_id}:${body.scope}`)
    const [id, expires, proof] = (request.cookies.get(handoffCookie)?.value || '').split('.')
    const retryProof = derive(`retry:${id}:${expires}:${key}`)
    const transfer = body.scope === 'combined' && Number(expires) > Date.now()
        && (proof === retryProof || proof === derive(`bind:${id}:${expires}:${user.email.toLowerCase()}`))
    const response = NextResponse.json({ key, previousKey: transfer ? derive(`guest:${id}:${body.scope}`) : undefined }, { headers })
    if (guest) response.cookies.delete(guestCookie)
    // If the tab closes after the response headers but before the encrypted
    // copy completes, allow the same verified session to retry the transfer.
    if (transfer && proof !== retryProof) response.cookies.set(handoffCookie, `${id}.${expires}.${retryProof}`, options)
    else if (!transfer && id && body.scope === 'combined') response.cookies.delete(handoffCookie)
    return response
}
