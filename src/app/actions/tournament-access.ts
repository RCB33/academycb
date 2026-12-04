'use server'

import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { createRecoveryClient } from '@/lib/supabase/recovery-client'

export async function sendTournamentAccess(guardianId: string, displayedEmail: string) {
    const { supabase } = await requireAdmin()
    if (!z.string().uuid().safeParse(guardianId).success) return { error: 'Ficha de tutor no válida.' }

    const { data: guardian, error } = await supabase.from('guardians')
        .select('email,user_id').eq('id', guardianId).single()
    const email = guardian?.email?.trim().toLowerCase()
    if (error || !z.string().email().safeParse(email).success || email !== displayedEmail) {
        return { error: 'Actualiza la ficha y revisa el correo del tutor antes de enviar.' }
    }
    const matches = await supabase.from('guardians').select('id').ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    if (matches.error || matches.data?.length !== 1 || matches.data[0].id !== guardianId) {
        return { error: 'Revisa las fichas de tutor que comparten este correo antes de enviar.' }
    }
    if (guardian?.user_id) {
        const { data, error: accountError } = await createAdminClient().auth.admin.getUserById(guardian.user_id)
        if (accountError || data.user?.email?.toLowerCase() !== email || Date.parse(data.user?.banned_until || '') > Date.now()) {
            return { error: 'Revisa el correo y el estado de la cuenta vinculada antes de enviar.' }
        }
    }

    // Isolate Auth from the administrator's cookies. Only the email recipient can complete verification.
    const { error: sendError } = await createRecoveryClient().auth.signInWithOtp({
        email,
        options: { shouldCreateUser: !guardian.user_id, emailRedirectTo: 'https://www.academycostabrava.com/torneos/inscripcion/verificar' },
    })
    if (sendError) return { error: sendError.status === 429
        ? 'Se ha solicitado un enlace recientemente. Espera un minuto antes de repetir.'
        : 'No se pudo confirmar el envío del enlace de torneos.' }
    return { success: true }
}
