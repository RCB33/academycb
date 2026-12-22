'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createTranslator, type Locale } from '@/lib/i18n/translate'
import { useViewOnly } from '@/components/admin/view-only'

type Player = { id: string; name: string; starts: string[] }

export function StartMonthlyCard({ players = [], guardianId, enabled, locale, family = false, currentMonthDue = false, futureDue = true }: { players?: Player[]; guardianId: string; enabled: boolean; locale: Locale; family?: boolean; currentMonthDue?: boolean; futureDue?: boolean }) {
    const t = createTranslator(locale)
    const viewOnly = useViewOnly()
    const router = useRouter()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [separate, setSeparate] = useState(false)
    const [child, setChild] = useState('')
    const [chosenDay, setChosenDay] = useState(0)
    const dayOf = (date: string) => Number(date.slice(-2))
    const starts = players.flatMap(p => p.starts)
    const recommended = Math.max(1, ...starts.map(dayOf).filter(n => n <= 5))
    const day = chosenDay || recommended
    const multiple = players.length > 1
    const selected = separate ? players.filter(p => p.id === child) : players
    const cannotSubmit = !enabled || viewOnly || busy || (separate && selected.length !== 1)
    return <div className="space-y-3">
        {players.length > 0 && <fieldset disabled={busy || viewOnly || !enabled} className="min-w-0 space-y-3 text-sm text-navy">
            <legend className="font-bold">{t(multiple ? '¿Cómo quieres pagar las mensualidades?' : 'Jugador incluido')}</legend>
            <ul className="space-y-1">
                {players.map(p => <li key={p.id} className="break-words">
                    <strong>{p.name}</strong>
                    {[...new Set(p.starts)].map(date => <span key={date} className="block text-slate-600">
                        {t('Incorporación')} · {date.split('-').reverse().join('/')}
                        {dayOf(date)>5 && <> · {t('Primera cuota al autorizar')}</>}
                    </span>)}
                </li>)}
            </ul>
            {multiple && <>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-3 font-semibold">
                    <input type="radio" name={'plan-'+guardianId} checked={!separate} onChange={()=>setSeparate(false)} />
                    {t('Un solo cargo mensual para todos')}
                </label>
                {!separate && <label className="block">{t('Día del cobro mensual')}
                    <select className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2" value={day} onChange={e=>setChosenDay(Number(e.target.value))}>
                        {[1,2,3,4,5].map(n=><option key={n} value={n}>{t('Día')} {n}{n===recommended?' · '+t('Recomendado'):''}</option>)}
                    </select>
                </label>}
                {!separate && day < recommended && <p role="alert" className="rounded-lg bg-amber-100 p-3">
                    {t('Con este día, alguna cuota se cobrará antes de la incorporación. Revisa las fechas antes de confirmar.')}
                </p>}
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-3 font-semibold">
                    <input type="radio" name={'plan-'+guardianId} checked={separate} onChange={()=>setSeparate(true)} />
                    {t('Pagar por separado')}
                </label>
                {separate && <label className="block">{t('Elige un jugador. Después vuelve a Pagos para autorizar al siguiente con la misma tarjeta u otra.')}
                    <select className="mt-2 min-h-11 w-full rounded-lg border bg-white p-2" value={child} onChange={e=>setChild(e.target.value)}>
                        <option value="">{t('Selecciona un jugador')}</option>
                        {players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                </label>}
            </>}
        </fieldset>}
        <button disabled={cannotSubmit} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-gold px-5 py-3 text-center text-sm font-bold text-navy disabled:opacity-50 sm:w-auto" onClick={async () => {
            setBusy(true); setError('')
            try {
                const response = await fetch('/api/billing/monthly', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                    guardianId, children: players.length ? selected.map(p => p.id) : undefined,
                    day: multiple && !separate ? day : undefined
                }) })
                const result = await response.json()
                if (!response.ok) throw Error(result.error)
                if (!/^\/portal\/pagos\/solicitud\/[0-9a-f-]{36}$/i.test(result.url)) throw Error(t('No se pudo abrir la autorización.'))
                router.push(result.url)
            } catch (e) { setError(e instanceof Error ? e.message : t('No se pudo abrir la autorización.')); setBusy(false) }
        }}>{t(busy ? 'Abriendo tus mensualidades…' : separate ? 'Revisar el pago individual' : family ? 'Revisar el pago familiar y añadir tarjeta' : currentMonthDue ? (futureDue ? 'Pagar este mes y activar mensualidades' : 'Pagar la última mensualidad') : 'Añadir tarjeta y activar mensualidades')}</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
}
