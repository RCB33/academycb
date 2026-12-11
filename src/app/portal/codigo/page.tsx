import type { Metadata } from 'next'
import { EmailCodeForm } from './email-code-form'

import { registrationReturnPath } from '@/lib/portal-return'

function registrationNext(origin?: string) {
    if (!origin) return undefined
    try {
        const callback = new URL(origin)
        return callback.pathname === '/auth/callback' ? registrationReturnPath(callback.searchParams.get('next')) || undefined : undefined
    } catch { return undefined }
}

export const metadata: Metadata = { title: 'Acceso con código', robots: { index: false, follow: false } }

export default async function EmailCodePage({ searchParams }: { searchParams: Promise<{ type?: string; next?: string; inicio?: string; origen?: string }> }) {
    const query = await searchParams
    return <EmailCodeForm initialType={query.type === 'invite' || query.type === 'signup' ? query.type : 'recovery'} requestMode={query.inicio === '1' ? 'first' : query.inicio === 'recuperar' ? 'reset' : undefined} next={query.type === 'signup' ? registrationNext(query.origen) : query.next} />
}
