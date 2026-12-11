import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { hasFamilyPortalAccess } from '@/lib/family-portal-access'
import { getFamilyOnboardingState } from '@/lib/family-onboarding'
import { FamilyOnboarding } from '@/components/portal/family-onboarding'
import { getLocale } from '@/lib/i18n/server'
import { getRoleHome, isAppRole } from '@/lib/roles'

import { registrationReturnPath } from '@/lib/portal-return'

export default async function EnrollmentStatusPage({ searchParams }: { searchParams: Promise<{ continuar?: string }> }) {
    const db = await createClient()
    const { data: { user } } = await db.auth.getUser()
    if (!user) redirect('/inscripcion')
    const { data: profile, error } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (error) throw new Error('No se pudo consultar tu acceso.')
    if (isAppRole(profile?.role) && profile.role !== 'guardian') redirect(getRoleHome(profile.role))
    if (await hasFamilyPortalAccess(db, user)) redirect('/portal/dashboard')
    const state = await getFamilyOnboardingState()
    const continuation = registrationReturnPath((await searchParams).continuar || null)
    if (state === 'start' && continuation) redirect(continuation)
    return <main className="bg-slate-50 px-4 py-10"><FamilyOnboarding state={state} locale={await getLocale()} /></main>
}
