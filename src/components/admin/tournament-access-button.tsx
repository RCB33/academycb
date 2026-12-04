'use client'

import { useState } from 'react'
import { Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { sendTournamentAccess } from '@/app/actions/tournament-access'

export function TournamentAccessButton({ guardianId, email }: { guardianId: string; email?: string | null }) {
    const [busy, setBusy] = useState(false)
    async function send() {
        if (!email || busy || !window.confirm(`¿Enviar el enlace de inscripción a torneos a ${email}?`)) return
        setBusy(true)
        try {
            const result = await sendTournamentAccess(guardianId, email.trim().toLowerCase())
            if (result.error) toast.error(result.error)
            else toast.success(`Envío solicitado a ${email}. El tutor podrá continuar desde el correo.`)
        } catch {
            toast.error('No se pudo confirmar el envío. Revisa la ficha antes de repetir.')
        } finally {
            setBusy(false)
        }
    }
    return <Button type="button" variant="outline" disabled={!email || busy} onClick={send}>
        <Mail aria-hidden="true" />{busy ? 'Enviando…' : 'Enviar enlace de torneos'}
    </Button>
}
