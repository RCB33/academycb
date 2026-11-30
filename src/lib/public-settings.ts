import 'server-only'

import { createClient } from '@supabase/supabase-js'

export type PublicSettings = Record<string, string>

export async function getPublicSettings(): Promise<PublicSettings> {
    // Public settings must not inherit a visitor's stale or not-yet-valid JWT.
    // The anonymous client remains subject to RLS and selects public rows only.
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { data, error } = await supabase
        .from('academy_settings')
        .select('key, value')
        .eq('is_public', true)

    if (error) {
        console.error('Unable to load public academy settings:', error)
        return {}
    }

    return Object.fromEntries(
        (data || [])
            .filter((row): row is { key: string; value: string | null } => Boolean(row.key))
            .map((row) => [row.key, row.value || ''])
    )
}
