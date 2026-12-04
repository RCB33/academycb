'use client'

import { useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function VerifyTournamentAccess() {
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [manual, setManual] = useState(false)
    const savedCode = useRef('')
    async function verify(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (busy) return
        const data = new FormData(event.currentTarget)
        const email = String(data.get('email') || '').trim().toLowerCase()
        const supplied = new URLSearchParams(location.hash.slice(1)).get('codigo')
        if (supplied) {
            savedCode.current = supplied
            history.replaceState(null, '', location.pathname)
        }
        const token = manual ? String(data.get('code') || '').trim() : savedCode.current
        if (!/^\d{6,10}$/.test(token)) {
            setManual(true)
            setError('Introduce el código que aparece en tu correo de torneos.')
            return
        }
        setBusy(true)
        setError('')
        try {
            const { data: auth, error: rejected } = await createClient().auth.verifyOtp({ email, token, type: 'email' })
            if (rejected || !auth.session) {
                setManual(true)
                setError('Revisa el correo y el código del mensaje más reciente. Si ha caducado, solicita un enlace nuevo.')
                return
            }
            window.location.replace('/torneos/inscripcion')
        } catch {
            setError('No se pudo conectar. Inténtalo de nuevo.')
        } finally {
            setBusy(false)
        }
    }
    return <main className="mx-auto w-full max-w-lg px-4 py-14">
        <h1 className="text-3xl font-bold text-navy">Inscripción a torneos</h1>
        <p className="mt-3 text-slate-600">Escribe el correo donde has recibido el enlace para abrir las inscripciones de tu familia.</p>
        <form className="my-6 space-y-4" onSubmit={verify}>
            <label className="block font-semibold">Correo del tutor<Input required type="email" name="email" autoComplete="email" /></label>
            {manual && <label className="block font-semibold">Código del correo<Input required name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} /></label>}
            <Button disabled={busy} className="w-full bg-navy text-white">{busy ? 'Verificando…' : 'Continuar a torneos'}</Button>
            <p role="status" className="text-sm text-red-700">{error}</p>
        </form>
        <Link href="/torneos/inscripcion" className="underline">Solicitar otro enlace</Link>
    </main>
}
