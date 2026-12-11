'use client'
import { useT, useLocale } from '@/lib/i18n/client'
import Link from 'next/link'


import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { getRoleHome, isAppRole } from '@/lib/roles'
import { PortalEntryLoading } from '@/components/portal/portal-entry-loading'
import { portalReturnPath } from '@/lib/portal-return'

export function LoginForm({ next }: { next?: string | null }) {
    const translate = useT()
    const locale = useLocale()
    const labels = {
        es: { first: 'Es mi primera vez · Crear contraseña', forgot: 'He olvidado mi contraseña', have: 'Tengo un código de bienvenida' },
        ca: { first: 'És la meva primera vegada · Crear contrasenya', forgot: 'He oblidat la contrasenya', have: 'Tinc un codi de benvinguda' },
        en: { first: 'First time here? Create a password', forgot: 'I forgot my password', have: 'I have a welcome code' },
    }[locale]
    const destination = next ? '&next=' + encodeURIComponent(next) : ''

    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [loading, setLoading] = useState(false)
    const [entering, setEntering] = useState(false)
    const loginInFlight = useRef(false)
    const router = useRouter()
    const supabase = useMemo(() => createClient(), [])

    useEffect(() => {
        const isPasswordLink = (type: string | null) => type === 'invite' || type === 'recovery'
        const redirectPasswordLink = () => {
            const currentType = new URLSearchParams(window.location.hash.slice(1)).get('type')
            if (!isPasswordLink(currentType)) return false

            router.replace(`/portal/establecer-contrasena${window.location.hash}`)
            return true
        }

        if (redirectPasswordLink()) return

        window.addEventListener('hashchange', redirectPasswordLink)

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            const needsInitialPassword = session?.user.user_metadata?.password_set !== true

            if (event === 'PASSWORD_RECOVERY' || (session && needsInitialPassword)) {
                router.replace('/portal/establecer-contrasena')
            }
        })

        return () => {
            window.removeEventListener('hashchange', redirectPasswordLink)
            subscription.unsubscribe()
        }
    }, [router, supabase])

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        if (loginInFlight.current) return
        loginInFlight.current = true
        setEntering(false)
        setLoading(true)

        try {
            const { error } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            })

            if (error) {
                toast.error(translate("Error al iniciar sesión: ") + translate(error.message))
                loginInFlight.current = false
                setLoading(false)
            } else {
                setEntering(true)
                // Keep the transition visible while the destination loads.
                // Check role
                const { data: { user } } = await supabase.auth.getUser()
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('role')
                    .eq('id', user?.id)
                    .single()

                router.refresh()

                const next=profile?.role==='guardian'?portalReturnPath(new URLSearchParams(window.location.search).get('next')):null
                router.push(next||getRoleHome(isAppRole(profile?.role) ? profile.role : null))
            }
        } catch {
            toast.error(translate("Ha ocurrido un error inesperado"))
            loginInFlight.current = false
            setLoading(false)
        }
    }

    if (loading) return <PortalEntryLoading checking={!entering} />

    return (
        <Card className="!bg-white/10 backdrop-blur-lg !border-white/20 shadow-2xl">
            <CardContent className="pt-6">
                <form onSubmit={handleLogin} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="email" className="text-white">{translate("Email")}</Label>
                        <Input
                            id="email"
                            autoComplete="username"
                            type="email"
                            placeholder={translate("tu@email.com")}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            className="bg-white/10 border-white/20 text-white placeholder:text-gray-400 focus:border-primary"
                        />
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label htmlFor="password" className="text-white">{translate("Contraseña")}</Label>
                        </div>
                        <Input
                            id="password"
                            autoComplete="current-password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            className="bg-white/10 border-white/20 text-white placeholder:text-gray-400 focus:border-primary"
                        />
                    </div>
                    <Button type="submit" className="w-full font-bold" style={{ backgroundColor: '#D4AF37', color: '#0C2241' }} disabled={loading}>
                        {translate(loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null)}
                        {translate("Entrar")}</Button>
                </form>
            </CardContent>
            <CardFooter className="flex-col gap-2 border-t border-white/10 p-4 text-center">
                <Link href={'/portal/codigo?inicio=1' + destination} className="flex min-h-12 w-full items-center justify-center rounded-xl bg-white px-4 py-3 text-center text-base font-bold text-navy hover:bg-slate-100">{labels.first}</Link>
                <Link href={'/portal/codigo?inicio=recuperar' + destination} className="flex min-h-11 items-center text-sm font-semibold text-white underline">{labels.forgot}</Link>
                <Link href={'/portal/codigo?type=invite' + destination} className="text-sm font-semibold text-gold underline">{labels.have}</Link>
                <Link href="/inscripcion" className="mt-3 text-sm font-semibold text-white underline">{translate('¿Aún no te has inscrito? Completar inscripción')}</Link>
            </CardFooter>
        </Card>
    )
}
