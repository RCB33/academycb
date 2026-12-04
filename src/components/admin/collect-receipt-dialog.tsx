'use client'

import { useState } from 'react'
import { collectManualBatch, getReceiptsToCollect } from '@/app/actions/finance'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { toast } from 'sonner'

type Receipt = Awaited<ReturnType<typeof getReceiptsToCollect>>[number]
const money = (value: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value)
const childKey = (receipt: Receipt) => receipt.child_id || 'unassigned'
function receiptTitle(receipt: Receipt) {
    if (receipt.concept_code === 'monthly' && receipt.covered_month) {
        return `Academia · ${new Date(`${receipt.covered_month}-01T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}`
    }
    if (receipt.concept_code === 'monthly') return `Mensualidad sin mes asignado · ${receipt.description || 'Revisar recibo'}`
    const concepts: Record<string, string> = { registration: 'Matrícula', plus: 'Plan Plus', kit: 'Equipación', campus: 'Campus', tournament: 'Torneo' }
    const concept = concepts[receipt.concept_code || '']
    return [concept, receipt.description].filter(Boolean).join(' · ') || receipt.type
}

function collectionMethod(method?: string | null) {
    if (method === 'efectivo' || method === 'cash') return 'cash'
    if (method === 'transferencia' || method === 'transfer') return 'transfer'
    if (method === 'bizum' || method === 'external_card') return method
    return ''
}

export function CollectReceiptDialog({ paymentId, childId, onSaved, cashOnly=false, singleReceipt=false, label, statusButton }: { statusButton?: { label: string; color: string }; cashOnly?:boolean; singleReceipt?:boolean; label?:string; paymentId?: string; childId?: string; onSaved: () => Promise<void> }) {
    const [open, setOpen] = useState(false)
    const [receipts, setReceipts] = useState<Receipt[]>([])
    const [selectedChild, setSelectedChild] = useState<string | null>(null)
    const [search, setSearch] = useState('')
    const [busy, setBusy] = useState(false)
    const [loading, setLoading] = useState(false)
    const [lines, setLines] = useState<Record<string, string>>({})
    const [requestId, setRequestId] = useState('')
    const sumCents = Object.values(lines).reduce((sum, value) => sum + Math.round(Number(value || 0) * 100), 0)
    const selectedReceipts = receipts.filter(receipt => receipt.id in lines)
    const validAmounts = selectedReceipts.length === Object.keys(lines).length && selectedReceipts.length > 0 && selectedReceipts.every(receipt => {
        const amount = Number(lines[receipt.id])
        return Number.isFinite(amount) && amount > 0 && amount <= receipt.remaining && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.00001
    })
    const students = Array.from(new Map(receipts.map(receipt => [childKey(receipt), { id: childKey(receipt), name: receipt.childName }])).values())
        .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    const currentStudent = students.find(student => student.id === selectedChild)
    const visibleReceipts = receipts.filter(receipt => childKey(receipt) === selectedChild)
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    const matches = students.filter(student => normalize(student.name).includes(normalize(search)))

    async function show() {
        setOpen(true); setLoading(true); setSearch(''); setSelectedChild(null); setReceipts([]); setLines({}); setRequestId(crypto.randomUUID())
        try {
            const all = await getReceiptsToCollect(singleReceipt ? paymentId : undefined)
            const rows = all.filter(p => p.remaining > 0 && (!statusButton || !['stripe', 'tarjeta'].includes(p.method || '')) && (!childId || p.child_id === childId) && (!cashOnly || p.type === 'academy') && (!singleReceipt || p.id === paymentId))
            setReceipts(rows)
            const initial = rows.find(p => p.id === paymentId)
            setSelectedChild(initial ? childKey(initial) : childId || null)
            if (initial) setLines({ [initial.id]: String(initial.remaining) })
        }
        catch { toast.error('No se pudieron cargar los recibos'); setOpen(false) }
        finally { setLoading(false) }
    }
    function chooseReceipt(receipt: Receipt, checked: boolean) {
        setLines(previous => {
            const next = { ...previous }
            if (checked) next[receipt.id] = String(receipt.remaining)
            else delete next[receipt.id]
            return next
        })
    }
    async function save(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!validAmounts || busy) return
        const data = new FormData(event.currentTarget)
        setBusy(true)
        try {
            const result = await collectManualBatch({ requestId, lines: selectedReceipts.map(receipt => ({ id: receipt.id, amount: Number(lines[receipt.id]), version: receipt.updated_at })), total: sumCents / 100, date: String(data.get('date')), method: String(data.get('method')), note: String(data.get('note') || '') })
            if (!result.success) { toast.error(result.error); return }
            toast.success('Pago registrado. Los saldos de los conceptos elegidos están actualizados.')
            setOpen(false); await onSaved()
        } catch { toast.error('No se pudo confirmar. Revisa el estado antes de volver a intentarlo.') }
        finally { setBusy(false) }
    }
    return <>
        {statusButton ? <Button type="button" variant="outline" size="sm" className={`min-h-11 rounded-full px-3 text-xs font-bold ${statusButton.color}`} onClick={show} aria-label={`${statusButton.label} · registrar cobro de ${label}`}>{statusButton.label}</Button> :
        <Button size="sm" className={singleReceipt ? 'h-auto min-h-11 w-full whitespace-normal text-left' : undefined} onClick={show}>{label || (cashOnly ? 'Validar efectivo recibido' : 'Registrar pago')}</Button>}
        <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value) }}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogTitle>{statusButton ? 'Confirmar cobro' : label || 'Registrar pago'}</DialogTitle>
                <DialogDescription>{statusButton ? 'Comprueba cuánto has recibido, la fecha y el método de pago.' : singleReceipt ? 'Registra el dinero ya recibido para este mes. Si abonas solo una parte, el resto seguirá pendiente. Los demás meses no cambian.' : 'Elige al alumno y marca qué meses o conceptos ha pagado. Cada recibo es un importe pendiente, no un alumno distinto.'}</DialogDescription>
                {loading ? <p>Cargando…</p> : <form onSubmit={save} className="space-y-4">
                    <fieldset disabled={busy} className="space-y-4">
                        {!receipts.length && <p role="status" className="text-sm">{singleReceipt ? 'Este recibo ya no está disponible para registrar un pago manual. Puede haberse cobrado o estar vinculado a Stripe. Cierra y actualiza la ficha para comprobarlo.' : 'No hay recibos pendientes disponibles. Revisa la inscripción y sus cuotas si falta algún mes.'}</p>}
                        {!singleReceipt && receipts.length > 0 && <>
                            {!selectedChild ? <section className="space-y-3" aria-label="Elegir alumno">
                                <h3 className="font-bold">1. Elige al alumno</h3>
                                <label className="block text-sm">Buscar alumno<Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Escribe su nombre" /></label>
                                <div className="max-h-60 space-y-2 overflow-y-auto">
                                    {matches.map(student => <button key={student.id} type="button" className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border p-3 text-left hover:bg-slate-50" onClick={() => { setSelectedChild(student.id); setSearch('') }}>
                                        <span className="font-semibold">{student.name}</span>
                                        <span className="text-xs text-slate-500">{receipts.filter(receipt => childKey(receipt) === student.id).length} conceptos pendientes →</span>
                                    </button>)}
                                    {!matches.length && <p role="status" className="text-sm text-slate-600">No hay alumnos con recibos pendientes que coincidan con ese nombre.</p>}
                                </div>
                            </section> : <section className="space-y-3" aria-label="Conceptos pendientes del alumno">
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                                    <p className="font-bold">{currentStudent?.name}</p>
                                    {!childId && <Button type="button" variant="outline" size="sm" className="h-auto min-h-11 whitespace-normal text-left" onClick={() => { setSelectedChild(null); setLines({}); setSearch('') }}>Cambiar alumno y vaciar selección</Button>}
                                </div>
                                <h3 className="font-bold">2. Marca qué ha pagado</h3>
                                <p className="text-xs text-slate-600">Aquí solo aparecen los conceptos pendientes de {currentStudent?.name}. Puedes elegir uno o varios.</p>
                                <div className="max-h-64 space-y-2 overflow-y-auto">
                                    {visibleReceipts.map(receipt => <label key={receipt.id} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm">
                                        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={receipt.id in lines} onChange={event => chooseReceipt(receipt, event.target.checked)} />
                                        <span className="min-w-0"><span className="block font-semibold">{receiptTitle(receipt)}</span><span className="block">Pendiente: <strong>{money(receipt.remaining)}</strong>{receipt.paid > 0 && ` · Ya abonado: ${money(receipt.paid)}`}</span><span className="block text-xs text-slate-500">Vencimiento: {receipt.due_date ? new Date(`${receipt.due_date}T12:00:00`).toLocaleDateString('es-ES') : 'sin fecha'}</span></span>
                                    </label>)}
                                </div>
                            </section>}
                        </>}
                        {selectedReceipts.length > 0 && <section className="space-y-3" aria-label="Confirmar importe recibido">
                            {!singleReceipt && <h3 className="font-bold">3. Confirma el dinero recibido</h3>}
                            {selectedReceipts.map(receipt => {
                                const value = lines[receipt.id]
                                const after = Math.max(0, Math.round(receipt.remaining * 100) - Math.round(Number(value || 0) * 100)) / 100
                                return <div key={receipt.id} className="space-y-2 rounded-xl border p-3 text-sm">
                                    <p className="font-semibold">{receipt.childName} · {receiptTitle(receipt)}</p>
                                    <p>Cuota: {money(Number(receipt.amount))} · Ya abonado: {money(receipt.paid)} · Pendiente: {money(receipt.remaining)}</p>
                                    <label className="block">Importe recibido para este concepto (€)<Input type="number" required min="0.01" max={receipt.remaining} step="0.01" value={value} onChange={event => setLines(previous => ({ ...previous, [receipt.id]: event.target.value }))} /></label>
                                    <p>Quedará pendiente: <strong>{money(after)}</strong></p>
                                    {!singleReceipt && <Button type="button" variant="ghost" size="sm" onClick={() => chooseReceipt(receipt, false)}>Quitar de este pago</Button>}
                                </div>
                            })}
                            {!singleReceipt && <p className="text-xs text-slate-600">Si solo has recibido una parte, cambia el importe de ese concepto. El resto seguirá pendiente.</p>}
                            {!childId && !singleReceipt && selectedChild && <details className="rounded-xl border p-3 text-sm"><summary className="cursor-pointer font-semibold">¿Un solo pago para hermanos?</summary><p className="my-2 text-xs text-slate-600">Puedes añadir otro alumno a este mismo cobro. Deben compartir tutor; se comprobará al guardar.</p><Button type="button" variant="outline" onClick={() => { setSelectedChild(null); setSearch('') }}>Añadir hermano al mismo pago</Button></details>}
                            {!statusButton && <p aria-live="polite" className="rounded-xl bg-slate-100 p-3 font-bold">Total a registrar: {money(sumCents / 100)}</p>}
                            <label className="block text-sm">Fecha real de recepción<Input name="date" type="date" required max={new Date().toLocaleDateString('en-CA')} defaultValue={singleReceipt && !statusButton ? '' : new Date().toLocaleDateString('en-CA')} /></label>
                            <label className="block text-sm">Método utilizado<select name="method" required defaultValue={statusButton ? collectionMethod(selectedReceipts[0]?.method) : undefined} className="mt-1 w-full rounded border p-2">{statusButton && <option value="" disabled>Elige cómo has recibido el pago</option>}{cashOnly ? <option value="cash">Efectivo</option> : <><option value="transfer">Transferencia</option><option value="cash">Efectivo</option><option value="bizum">Bizum</option><option value="external_card">Tarjeta / TPV externo (ya recibido)</option></>}</select></label>
                            {!statusButton && <p className="text-xs text-slate-500">Este formulario registra un importe ya recibido. No carga ninguna tarjeta ni crea una suscripción en Stripe.</p>}
                            {!statusButton && <label className="block text-sm">Referencia u observaciones (opcional)<Input name="note" maxLength={500} placeholder="Ej. Recibido del tutor el lunes" /></label>}
                            {!statusButton && <label className="flex gap-2 text-sm"><input type="checkbox" required />Confirmo que hemos recibido este importe para los conceptos seleccionados.</label>}
                        </section>}
                        <Button type="submit" disabled={!validAmounts || busy} className="w-full">{busy ? 'Guardando…' : statusButton ? `Confirmar cobro de ${money(sumCents / 100)}` : 'Confirmar pago'}</Button>
                    </fieldset>
                </form>}
            </DialogContent>
        </Dialog>
    </>
}
