'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'

export function CalendarUnavailable() {
    const t = useT()
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    return <div role="status" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p>{t('No hemos podido cargar el calendario. El resto de tu información sigue disponible.')}</p>
        <Button type="button" variant="outline" disabled={pending} className="min-h-11 bg-white text-slate-900" onClick={() => startTransition(() => router.refresh())}>
            {t(pending ? 'Cargando calendario…' : 'Volver a cargar calendario')}
        </Button>
    </div>
}
