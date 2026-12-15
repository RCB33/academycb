'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CircleCheck, KeyRound, Loader2, Mail } from 'lucide-react'
import { LanguageSwitcher, useLocale } from '@/lib/i18n/client'
import { useHydrated } from '@/components/forms/use-hydrated'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const messages = {
    es: {
        inbox: 'Revisa tu correo', received: 'Ya tengo el código', edit: 'Corregir el correo',
        newLink: 'Volver a la inscripción y pedir otro enlace', first: 'Es mi primera vez', reset: 'Recuperar mi contraseña', requestIntro: 'Escribe el correo de la inscripción para solicitar un código. Cuando lo recibas podrás elegir tu contraseña.', send: 'Enviarme un código', confirmed: 'Correo confirmado', saveContinue: 'Guardar y continuar',
        linkIntro: 'Comprueba que este es tu correo y continúa para elegir tu contraseña.', continue: 'Continuar',
        title: 'Tu acceso a Academy', codeStep: '1. Verifica tu email', passwordStep: '2. Crea tu contraseña',
        intro: 'Escribe el email de la inscripción y el código que has recibido. Después crearás tu contraseña personal.',
        email: 'Email de la inscripción', code: 'Código del correo', verify: 'Validar código y continuar',
        passwordIntro: 'Email verificado. Crea tu contraseña para entrar en tu portal. A partir de ahora accederás con tu email y esta contraseña.',
        password: 'Nueva contraseña', confirmation: 'Repite la contraseña', hint: 'Al menos 8 caracteres. Usa una contraseña que no utilices en otras webs.',
        save: 'Guardar mi contraseña', request: 'Enviar un nuevo código a este email', back: 'Volver al inicio de sesión',
        sending: 'Enviando…', checking: 'Comprobando…', saving: 'Guardando…',
        saved: '¡Contraseña guardada!', savedIntro: 'Tu contraseña se ha guardado correctamente. A partir de ahora puedes acceder cuando quieras con tu email y esta contraseña.', enter: 'Entrar en mi portal', accessEmail: 'Tu email de acceso',
        sent: 'Si el correo está vinculado a un jugador o a una cuenta del equipo, podrás recibir un código. Revisa también el spam.',
        missing: '¿No llega el código?', help: 'Comprueba que usas el correo de la inscripción. Si ya enviaste la solicitud, pide a Academy que revise el acceso familiar antes de repetirla.', contact: 'Contactar con Academy',
        registration: '¿Aún no te has inscrito? Completar inscripción',
        emailRequired: 'Escribe un email válido para recibir el código.', mismatch: 'Las contraseñas no coinciden.',
        invalid_code: 'El código no es válido, ha caducado o ya se ha usado. Comprueba el email y el último código recibido, o solicita uno nuevo.',
        expired_setup: 'Esta verificación ya se ha utilizado o ha caducado. Si acabas de guardar tu contraseña, vuelve al inicio de sesión y entra con ella. Si no, solicita un nuevo código.',
        rate_limit: 'Has realizado varios intentos. Espera unos minutos antes de volver a intentarlo.',
        same_password: 'Elige una contraseña distinta de la anterior.', weak_password: 'Esta contraseña no es suficientemente segura. Prueba con otra más larga.',
        password_failed: 'No se ha podido guardar la contraseña. Comprueba los requisitos e inténtalo de nuevo.',
        unavailable: 'No se ha podido completar la operación. Inténtalo de nuevo en unos minutos.',
        invalid_request: 'Revisa el email, el código y las contraseñas. La contraseña debe tener entre 8 y 72 caracteres.',
    },
    ca: {
        inbox: 'Revisa el correu', received: 'Ja tinc el codi', edit: 'Corregir el correu',
        newLink: 'Tornar a la inscripció i demanar un altre enllaç', first: 'És la meva primera vegada', reset: 'Recuperar la contrasenya', requestIntro: 'Escriu el correu de la inscripció per demanar un codi. Quan el rebis podràs triar la contrasenya.', send: 'Envia’m un codi', confirmed: 'Correu confirmat', saveContinue: 'Desar i continuar',
        linkIntro: 'Comprova que aquest és el teu correu i continua per triar la contrasenya.', continue: 'Continuar',
        title: 'El teu accés a Academy', codeStep: '1. Verifica el teu email', passwordStep: '2. Crea la teva contrasenya',
        intro: 'Escriu l’email de la inscripció i el codi que has rebut. Després crearàs la teva contrasenya personal.',
        email: 'Email de la inscripció', code: 'Codi del correu', verify: 'Validar el codi i continuar',
        passwordIntro: 'Email verificat. Crea la teva contrasenya per entrar al portal. A partir d’ara hi accediràs amb el teu email i aquesta contrasenya.',
        password: 'Nova contrasenya', confirmation: 'Repeteix la contrasenya', hint: 'Com a mínim 8 caràcters. Fes servir una contrasenya que no utilitzis en altres webs.',
        save: 'Desar la meva contrasenya', request: 'Enviar un nou codi a aquest email', back: 'Tornar a l’inici de sessió',
        sending: 'Enviant…', checking: 'Comprovant…', saving: 'Desant…',
        saved: 'Contrasenya desada!', savedIntro: 'La teva contrasenya s’ha desat correctament. A partir d’ara pots accedir quan vulguis amb el teu email i aquesta contrasenya.', enter: 'Entrar al meu portal', accessEmail: 'El teu email d’accés',
        sent: 'Si el correu està vinculat a un jugador o a un compte de l’equip, podràs rebre un codi. Revisa també el correu brossa.',
        missing: 'No arriba el codi?', help: 'Comprova que fas servir el correu de la inscripció. Si ja has enviat la sol·licitud, demana a Academy que revisi l’accés familiar abans de repetir-la.', contact: 'Contactar amb Academy',
        registration: 'Encara no t’has inscrit? Completar la inscripció',
        emailRequired: 'Escriu un email vàlid per rebre el codi.', mismatch: 'Les contrasenyes no coincideixen.',
        invalid_code: 'El codi no és vàlid, ha caducat o ja s’ha utilitzat. Comprova l’email i l’últim codi rebut, o demana’n un de nou.',
        expired_setup: 'Aquesta verificació ja s’ha utilitzat o ha caducat. Si acabes de desar la contrasenya, torna a l’inici de sessió i entra amb ella. Si no, demana un nou codi.',
        rate_limit: 'Has fet diversos intents. Espera uns minuts abans de tornar-ho a provar.',
        same_password: 'Tria una contrasenya diferent de l’anterior.', weak_password: 'Aquesta contrasenya no és prou segura. Prova’n una de més llarga.',
        password_failed: 'No s’ha pogut desar la contrasenya. Comprova els requisits i torna-ho a provar.',
        unavailable: 'No s’ha pogut completar l’operació. Torna-ho a provar d’aquí a uns minuts.',
        invalid_request: 'Revisa l’email, el codi i les contrasenyes. La contrasenya ha de tenir entre 8 i 72 caràcters.',
    },
    en: {
        inbox: 'Check your email', received: 'I have the code', edit: 'Correct the email address',
        newLink: 'Return to registration and request a new link', first: 'First time here', reset: 'Reset my password', requestIntro: 'Enter your registration email to request a code. Once it arrives you can choose your password.', send: 'Send me a code', confirmed: 'Email confirmed', saveContinue: 'Save and continue',
        linkIntro: 'Check that this is your email and continue to choose your password.', continue: 'Continue',
        title: 'Your Academy access', codeStep: '1. Verify your email', passwordStep: '2. Create your password',
        intro: 'Enter the email used for registration and the code you received. Then create your personal password.',
        email: 'Registration email', code: 'Email code', verify: 'Verify code and continue',
        passwordIntro: 'Email verified. Create your password to enter your portal. From now on, use your email and this password to sign in.',
        password: 'New password', confirmation: 'Repeat your password', hint: 'At least 8 characters. Use a password you do not use on other websites.',
        save: 'Save my password', request: 'Send a new code to this email', back: 'Back to sign in',
        sending: 'Sending…', checking: 'Checking…', saving: 'Saving…',
        saved: 'Password saved!', savedIntro: 'Your password has been saved successfully. From now on, you can sign in whenever you like with your email and this password.', enter: 'Enter my portal', accessEmail: 'Your sign-in email',
        sent: 'You can receive a code if the email is linked to a player or a staff account. Check your spam folder too.',
        missing: 'No code yet?', help: 'Check that you used your registration email. If you already applied, ask Academy to check your family access before applying again.', contact: 'Contact Academy',
        registration: 'Not registered yet? Complete registration',
        emailRequired: 'Enter a valid email to receive the code.', mismatch: 'The passwords do not match.',
        invalid_code: 'The code is invalid, expired or already used. Check your email and the latest code, or request a new one.',
        expired_setup: 'This verification was already used or has expired. If you just saved your password, return to sign in and use it. Otherwise, request a new code.',
        rate_limit: 'Too many attempts. Wait a few minutes before trying again.',
        same_password: 'Choose a password different from your previous one.', weak_password: 'This password is not strong enough. Try a longer one.',
        password_failed: 'Your password could not be saved. Check the requirements and try again.',
        unavailable: 'The operation could not be completed. Please try again in a few minutes.',
        invalid_request: 'Check your email, code and passwords. Your password must contain between 8 and 72 characters.',
    },
}

export function EmailCodeForm({ initialType, requestMode, next }: { initialType: 'invite' | 'recovery' | 'signup'; requestMode?: 'first' | 'reset'; next?: string }) {
    const t = messages[useLocale()]
    const hydrated = useHydrated()
    const [type, setType] = useState(initialType)
    const [step, setStep] = useState<'request' | 'checking' | 'link' | 'code' | 'password' | 'complete'>(requestMode ? 'request' : 'checking')
    const [signupLinkError, setSignupLinkError] = useState(false)
    const [destination, setDestination] = useState('/portal')
    const completed = useRef(false)
    const [email, setEmail] = useState('')
    const [token, setToken] = useState('')
    const [password, setPassword] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const [busy, setBusy] = useState(false)
    const inFlight = useRef(false)
    const [cooldown, setCooldown] = useState(0)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState(false)
    const passwordInput = useRef<HTMLInputElement>(null)

    const openedFromEmail = useRef(false)
    useEffect(() => {
        if (requestMode) return
        if (openedFromEmail.current) return
        const fragment = new URLSearchParams((window.location.hash || '').slice(1))
        const address = fragment.get('email') || ''
        const code = fragment.get('codigo') || ''
        if (fragment.has('codigo')) {
            const clearFragment = () => window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
            if (initialType === 'signup' && /^\d{6,10}$/.test(code) && address) {
                openedFromEmail.current = true
                setEmail(address)
                const verify = async () => {
                    try {
                        const response = await fetch('/api/auth/email-code', {
                            method: 'POST', headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'verify', email: address, token: code, type: 'signup' }),
                        })
                        const result = await response.json()
                        if (!response.ok || result.step !== 'password') {
                            setError(t[result.error as keyof typeof t] || t.unavailable)
                            clearFragment()
                            setSignupLinkError(true)
                            setStep('code')
                            return
                        }
                        clearFragment()
                        setEmail(result.email)
                        setStep('password')
                    } catch { setError(t.unavailable); setSignupLinkError(true); setStep('code') }
                }
                void verify()
                return
            }
            clearFragment()
            if (initialType === 'recovery' && /^\d{6,10}$/.test(code) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
                openedFromEmail.current = true
                setEmail(address)
                setToken(code)
                setStep('link')
                return
            }
        }
        let active = true
        fetch('/api/auth/email-code', { cache: 'no-store' }).then(r => r.json()).then(data => {
            if (!active) return
            setStep(data.step === 'password' ? 'password' : 'code')
            if (data.email) setEmail(data.email)
            else { try { const remembered = sessionStorage.getItem('academy-access-email'); if (remembered) setEmail(remembered) } catch {} }
        }).catch(() => { if (active) setStep('code') })
        return () => { active = false }
    }, [initialType, requestMode, t])
    useEffect(() => { if (step === 'password') passwordInput.current?.focus() }, [step])
    useEffect(() => {
        if (cooldown <= 0) return
        const timer = setTimeout(() => setCooldown(value => value - 1), 1000)
        return () => clearTimeout(timer)
    }, [cooldown])

    async function submit(event: React.FormEvent) {
        event.preventDefault()
        if (step === 'request') { await sendCode(); return }
        if (inFlight.current || completed.current) return
        if (step === 'password' && password !== confirmation) { setError(t.mismatch); return }
        inFlight.current = true; setBusy(true); setError('')
        try {
            const response = await fetch('/api/auth/email-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(step === 'code' || step === 'link' ? { action: 'verify', email, token, type } : { action: 'password', password, confirmation, next }) })
            const result = await response.json()
            if (!response.ok) {
                setError(t[result.error as keyof typeof t] || t.unavailable)
                if (step === 'link' && result.error === 'invalid_code') { setStep('code'); setToken('') }
                if (result.error === 'expired_setup') { setStep('code'); setToken(''); setPassword(''); setConfirmation('') }
                return
            }
            if (result.step === 'password') { setStep('password'); setEmail(result.email); setToken(''); setNotice(false) }
            if (result.success) {
                completed.current = true
                setPassword(''); setConfirmation(''); setToken('')
                setDestination(result.next || '/portal'); setStep('complete')
                try { sessionStorage.removeItem('academy-access-email') } catch {}
            }
        } catch { setError(t.unavailable) }
        finally { if (!completed.current) { inFlight.current = false; setBusy(false) } }
    }

    async function sendCode() {
        if (inFlight.current || cooldown > 0) return
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(t.emailRequired); return }
        inFlight.current = true; setBusy(true); setError('')
        try {
            const response = await fetch('/api/auth/request-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim().toLowerCase() }) })
            if (!response.ok) { setError(response.status === 429 ? t.rate_limit : t.unavailable); return }
            setType('recovery'); setStep('code'); setToken(''); setNotice(true)
            try { sessionStorage.setItem('academy-access-email', email.trim()) } catch {}
            setCooldown(60)
            // Keep the flow correct when a parent reloads or opens the newest email.
            const url = new URL(window.location.href); url.hash = ''; url.searchParams.delete('inicio'); url.searchParams.set('type', 'recovery'); window.history.replaceState({}, '', url)
        } catch { setError(t.unavailable) }
        finally { inFlight.current = false; setBusy(false) }
    }

    if (!hydrated) return <main className="grid min-h-screen place-items-center bg-navy text-white"><p role="status">{t.checking}</p></main>
    const waiting = step === 'code' && notice
    const support = <aside className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-navy">
        <strong className="block">{t.missing}</strong>
        <p>{t.help}</p>
        <a className="inline-block font-bold underline" href="https://wa.me/34691179600">{t.contact}</a>
    </aside>
    const resend = <Button type="button" variant="outline" disabled={busy || cooldown > 0} onClick={sendCode} className="min-h-12 h-auto w-full whitespace-normal py-3 text-navy">{busy ? t.sending : t.request}{cooldown > 0 ? ` (${cooldown}s)` : ''}</Button>

    return <main className="flex min-h-screen items-center justify-center bg-navy px-4 py-10">
        <div className="w-full max-w-md">
            <div className="mb-5 flex justify-end"><LanguageSwitcher /></div>
            <section className="rounded-3xl border border-white/15 bg-white p-6 shadow-2xl sm:p-8" aria-labelledby="code-access-title">
                {step === 'complete' ? <CircleCheck aria-hidden="true" className="mb-5 h-16 w-16 rounded-full bg-emerald-50 p-3 text-emerald-600" /> : <KeyRound aria-hidden="true" className="mb-4 h-9 w-9 text-gold" />}
                <h1 id="code-access-title" aria-live="polite" className="font-heading text-3xl font-black text-navy">{waiting ? t.inbox : step === 'complete' ? t.saved : step === 'password' ? t.confirmed : step === 'request' ? (requestMode === 'first' ? t.first : t.reset) : t.title}</h1>
                {waiting ? <div className="mt-5 space-y-4">
                    <p className="break-all font-semibold text-navy">{email}</p>
                    <p role="status" className="text-sm text-slate-700">{t.sent}</p>
                    <Button disabled={busy} onClick={() => { setNotice(false); setError('') }} className="min-h-12 w-full bg-gold font-bold text-navy">{t.received}</Button>
                    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                    {resend}
                    <button disabled={busy} className="min-h-11 w-full text-sm font-bold text-navy underline" onClick={() => {
                        setNotice(false)
                        setCooldown(0)
                        setError('')
                        setStep('request')
                    }}>{t.edit}</button>
                    {support}
                </div> : signupLinkError ? <div className="mt-5 space-y-4">
                    <p role="alert" className="text-sm text-red-700">{error}</p>
                    <Link href={next || '/inscripcion?access=1'} className="flex min-h-12 items-center justify-center rounded-md bg-gold p-3 text-center font-bold text-navy">{t.newLink}</Link>
                </div> : step === 'checking' ? <p className="mt-6 flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />{t.checking}</p> : step === 'complete' ? <div className="mt-6" role="status">
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">{t.savedIntro}</p>
                    <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                        <p className="text-xs font-semibold text-emerald-800">{t.accessEmail}</p>
                        <p className="mt-1 break-all text-sm font-semibold text-navy">{email}</p>
                    </div>
                    <a href={destination} className="mt-6 flex min-h-12 items-center justify-center rounded-md bg-gold px-4 py-3 text-center font-bold text-navy">{t.enter}</a>
                </div> : <>
                    {step !== 'request' && <p className="mt-5 text-sm font-bold text-navy">{step === 'password' ? t.passwordStep : t.codeStep}</p>}
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{step === 'request' ? t.requestIntro : step === 'link' ? t.linkIntro : step === 'code' ? t.intro : t.passwordIntro}</p>
                    <form className="mt-6 space-y-4" onSubmit={submit}>
                        {step === 'link' ? <p className="break-all font-semibold text-navy">{email}</p> : step === 'code' || step === 'request' ? <>
                            <div className="space-y-2"><Label htmlFor="code-email">{t.email}</Label><Input id="code-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} disabled={busy} /></div>
                            {step === 'code' && <div className="space-y-2"><Label htmlFor="email-code">{t.code}</Label><Input id="email-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" minLength={6} maxLength={10} value={token} onChange={e => setToken(e.target.value.replace(/\D/g, ''))} required disabled={busy} className="h-14 text-center text-2xl tracking-[.25em]" /></div>}
                        </> : <>
                            <p className="flex items-center gap-2 break-all text-sm text-slate-600"><Mail className="h-4 w-4 shrink-0" />{email}</p>
                            <div className="space-y-2"><Label htmlFor="new-password">{t.password}</Label><Input ref={passwordInput} id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={password} onChange={e => setPassword(e.target.value)} required disabled={busy} aria-describedby="password-hint" /><p id="password-hint" className="text-xs leading-relaxed text-slate-500">{t.hint}</p></div>
                            <div className="space-y-2"><Label htmlFor="confirm-password">{t.confirmation}</Label><Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={confirmation} onChange={e => setConfirmation(e.target.value)} required disabled={busy} /></div>
                        </>}
                        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

                        <Button disabled={busy} className="min-h-12 h-auto w-full whitespace-normal bg-gold py-3 font-bold text-navy hover:bg-gold/90">{busy && <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />}{busy ? (step === 'request' ? t.sending : step === 'password' ? t.saving : t.checking) : step === 'request' ? t.send : step === 'link' ? t.continue : step === 'code' ? t.verify : type === 'signup' ? t.saveContinue : t.save}</Button>
                        {step === 'code' && resend}
                    </form>
                </>}
                {step === 'code' && !notice && type === 'recovery' && support}
                {step === 'code' && !notice && !signupLinkError && <Link href="/inscripcion" className="mt-5 block text-center text-sm font-semibold text-navy underline">{t.registration}</Link>}
                {step !== 'complete' && <Link href="/portal" className="mt-6 block text-center text-sm font-semibold text-navy underline">{t.back}</Link>}
            </section>
        </div>
    </main>
}
