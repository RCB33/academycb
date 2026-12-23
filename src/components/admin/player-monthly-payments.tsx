'use client'

import { useId, useState } from 'react'
import { currentAcademyMonth, monthlyPaymentStatus, type MonthlyReceipt, type MonthlyStatus } from '@/lib/monthly-payment-status'
import { receiptBalance } from '@/lib/receipt-balance'
import { MonthlyPaymentDot } from './monthly-payment-dot'
import { CollectReceiptDialog } from './collect-receipt-dialog'
import { ReceiptCollectionHistory } from './receipt-collection-history'
import { paymentMethodLabel } from '@/lib/payment-concepts'

type PlayerReceipt = MonthlyReceipt & {
    reported?: boolean
    id?: string
    description?: string | null
    method?: string | null
    paid_at?: string | null
    stripe_payment_intent_id?: string | null
    stripe_invoice_id?: string | null
}

const money = (amount: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(amount)
const monthName = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString('es-ES', { month: 'long' })
const colors = {
    paid: 'border-emerald-200 bg-emerald-50',
    partial: 'border-amber-200 bg-amber-50',
    pending: 'border-rose-200 bg-rose-50',
    waived: 'border-sky-200 bg-sky-50',
    missing: 'border-slate-200 bg-slate-50',
}

type MonthBalance = { reported:boolean; month: string; status: MonthlyStatus; paid: number; remaining: number }

function CurrentMonth({ row }: { row: MonthBalance }) {
    const details = {
        paid: ['Al corriente', `Abonado · ${money(row.paid)}`, 'text-emerald-900'],
        pending: ['Pendiente de pago', `Por pagar · ${money(row.remaining)}`, 'text-rose-900'],
        partial: ['Pago parcial', `Abonado ${money(row.paid)} · Saldo ${money(row.remaining)}`, 'text-amber-900'],
        waived: ['Cuota bonificada', 'Sin importe a cobrar', 'text-sky-900'],
        missing: ['Sin cuota creada', 'Sin recibo para comprobar el pago', 'text-slate-700'],
    }
    const [title, detail, tone] = row.reported
        ? ['Pago comunicado', 'Verificar en Finanzas', 'text-amber-900'] : details[row.status]
    return <div className={`rounded-xl border p-4 ${row.reported ? colors.partial : colors[row.status]} ${tone}`}>
        <p className="text-xs font-bold uppercase tracking-wide">Mes actual · {monthName(row.month)} {row.month.slice(0, 4)}</p>
        <p className="mt-1 text-xl font-black">{title}</p>
        <p className="mt-1 text-sm">{detail}</p>
    </div>
}

function BalanceGroup({ rows, future = false }: { rows: MonthBalance[]; future?: boolean }) {
    const total = rows.reduce((sum, row) => sum + Math.round(row.remaining * 100), 0) / 100
    const tone = !rows.length ? 'border-slate-200 bg-slate-50 text-slate-700'
        : future ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-rose-200 bg-rose-50 text-rose-900'
    return <div className={`rounded-xl border p-4 ${tone}`}>
        <p className="text-xs font-bold uppercase tracking-wide">{future ? 'Cuotas futuras' : 'Atrasos'}</p>
        <p className="mt-1 text-xl font-black">{money(total)}</p>
        <p className="mt-1 text-sm first-letter:uppercase">{rows.length ? rows.map(row => monthName(row.month)).join(', ')
            : future ? 'Sin cuotas futuras pendientes' : 'Sin atrasos registrados'}</p>
    </div>
}

export function PlayerMonthlyPayments({ payments, onViewPayments, childId, onSaved }: { payments: PlayerReceipt[]; onViewPayments?: () => void; childId?: string; onSaved?: () => Promise<void> }) {
    const headingId = useId()
    const [currentMonth] = useState(currentAcademyMonth)
    const [season, setSeason] = useState(() => Number(currentMonth.slice(0, 4)) - (Number(currentMonth.slice(5, 7)) < 9 ? 1 : 0))
    const months = Array.from({ length: 9 }, (_, index) => `${season + (index >= 4 ? 1 : 0)}-${String((index + 8) % 12 + 1).padStart(2, '0')}`)
    const active = payments.filter(p => p.type === 'academy' && p.concept_code === 'monthly' && !['cancelled', 'refunded'].includes(p.status))
    const rows = months.map(month => {
        const receipts = active.filter(p => p.covered_month === month)
        const balances = receipts.map(receiptBalance)
        return {
            month,
            receipts,
            reported: receipts.some(r=>r.reported && receiptBalance(r).remaining>0),
            scheduled: month > currentMonth && balances.some(balance => balance.remaining > 0),
            status: monthlyPaymentStatus(payments, month),
            paid: balances.reduce((sum, balance) => sum + Math.round(balance.paid * 100), 0) / 100,
            remaining: balances.reduce((sum, balance) => sum + Math.round(balance.remaining * 100), 0) / 100,
        }
    })
    const owing = rows.filter(row => row.status === 'pending' || row.status === 'partial')
    const current = rows.find(row => row.month === currentMonth)
    const overdue = owing.filter(row => row.month < currentMonth)
    const upcoming = owing.filter(row => row.month > currentMonth)
    const missing = rows.filter(row => row.status === 'missing')
    const unassigned = payments.filter(p => p.type === 'academy' && !p.covered_month && !p.concept_code && !['cancelled', 'refunded'].includes(p.status))
        .concat(active.filter(p => !p.covered_month))

    return <section aria-labelledby={headingId} className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <h2 id={headingId} className="text-lg font-bold text-navy">Cuotas de Academia · mes a mes</h2>
                <p className="mt-1 text-sm text-slate-600">Temporada {season}–{season + 1} · septiembre a mayo</p>
            </div>
            <div className="flex items-center gap-2">
                <button type="button" aria-label="Temporada anterior" onClick={() => setSeason(year => year - 1)} className="rounded-lg border px-3 py-2 font-bold">←</button>
                <span className="text-sm font-semibold" aria-live="polite">{season}–{season + 1}</span>
                <button type="button" aria-label="Temporada siguiente" onClick={() => setSeason(year => year + 1)} className="rounded-lg border px-3 py-2 font-bold">→</button>
            </div>
        </div>
        <div role="status" aria-label="Resumen de cuotas de la temporada" className={`grid gap-3 ${current ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {current && <CurrentMonth row={current} />}
            <BalanceGroup rows={overdue} />
            <BalanceGroup rows={upcoming} future />
        </div>
        {onSaved && <p className="text-sm text-slate-600">Para apuntar un cobro, pulsa «Registrar pago» en el mes correspondiente e indica cuánto recibiste y en qué fecha. Un pago en efectivo no cambia la forma de pago acordada para los siguientes meses. Los cobros de Stripe se actualizan automáticamente.</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map(row => <article key={row.month} aria-label={`${monthName(row.month)} ${row.month.slice(0, 4)}`} className={`rounded-xl border p-3 ${row.reported ? colors.partial : row.scheduled ? 'border-blue-200 bg-blue-50' : colors[row.status]}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                    <h3 className="font-bold capitalize text-navy">{monthName(row.month)} <span className="text-xs font-normal text-slate-500">{row.month.slice(0, 4)}</span></h3>
                    {row.month === currentMonth && <span className="text-xs font-semibold text-navy">Mes actual</span>}
                </div>
                {row.reported ? <span className="text-xs font-bold text-amber-900">En revisión</span> : <MonthlyPaymentDot status={row.status} future={row.scheduled} />}
                {row.status === 'missing' ? <p className="mt-2 text-xs text-slate-600">Sin recibo para comprobar el pago.</p> : <div className="mt-2 space-y-1 text-xs text-slate-700">
                    <p>Abonado: <strong>{money(row.paid)}</strong></p>
                    {row.remaining > 0 ? <p className={row.scheduled ? 'font-bold text-blue-900' : 'font-bold text-rose-800'}>{row.scheduled ? 'Por pagar' : 'Falta'}: {money(row.remaining)}</p> : <p>{row.status === 'waived' ? 'Cuota sin importe a cobrar.' : 'Recibos del mes cobrados.'}</p>}
                </div>}
                {row.receipts.map(receipt => {
                    const balance = receiptBalance(receipt)
                    const linkedToStripe = Boolean(receipt.stripe_payment_intent_id || receipt.stripe_invoice_id)
                    const allocations = (receipt.manual_receipt_allocations || []).filter(allocation => !allocation.voided_at)
                    return <div key={receipt.id || row.month} className="mt-3 space-y-2 text-xs text-slate-700">
                        {row.receipts.length > 1 && <p className="font-semibold">{receipt.description || 'Cuota mensual'} · Pendiente: {money(balance.remaining)}</p>}
                        {allocations.map((allocation, index) => <p key={allocation.id || index}>{money(Number(allocation.amount))} · {paymentMethodLabel(allocation.method)} · {new Date(`${allocation.paid_date}T12:00:00`).toLocaleDateString('es-ES')}</p>)}
                        {!allocations.length && balance.paid > 0 && <p>{paymentMethodLabel(receipt.method || null)}{receipt.paid_at && ` · ${new Date(receipt.paid_at).toLocaleDateString('es-ES')}`}</p>}
                        {balance.remaining > 0 && linkedToStripe && <p className="font-semibold">Cobro vinculado a Stripe. Revisa su estado antes de registrar otro pago.</p>}
                        {childId && onSaved && receipt.id && <>
                            {receipt.reported ? <a href="/admin/finanzas" className="block font-bold text-amber-900 underline">Pago comunicado · Verificar en Finanzas</a> : balance.remaining > 0 && ['pending', 'failed'].includes(receipt.status) && !linkedToStripe && <CollectReceiptDialog paymentId={receipt.id} childId={childId} cashOnly singleReceipt label={`Registrar pago de ${monthName(row.month)}`} onSaved={onSaved} />}
                            {!!receipt.manual_receipt_allocations?.length && <ReceiptCollectionHistory paymentId={receipt.id} onSaved={onSaved} />}
                        </>}
                    </div>
                })}
            </article>)}
        </div>
        <p className="text-xs text-slate-600">{missing.length > 0 ? `${missing.length} meses sin cuota creada. ` : ''}«Sin cuota creada» no significa pagado ni deuda confirmada. Solo se asigna un cobro a un mes cuando el recibo lo indica.</p>
        {unassigned.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Hay {unassigned.length} {unassigned.length === 1 ? 'recibo de Academia sin mes asignado' : 'recibos de Academia sin mes asignado'}. Revísalos en el historial: no marcan ningún mes como pagado.</p>}
        {onViewPayments && <button type="button" onClick={onViewPayments} className="rounded-xl bg-navy px-4 py-3 text-sm font-bold text-white">Ver detalle de recibos y pagos</button>}
    </section>
}
