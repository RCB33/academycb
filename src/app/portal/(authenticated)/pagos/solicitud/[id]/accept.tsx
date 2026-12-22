'use client'
import { useViewOnly } from '@/components/admin/view-only'
import { useState } from 'react'
import { INITIAL_PAYMENT_CTA, MONTHLY_PAYMENT_CTA } from '@/lib/payment-request-email'
export function AcceptBilling({id,totalCents,subscription,enabled,initial=false,monthlyOnly=false,selectedMonths=false}:{id:string;totalCents:number;subscription:boolean;enabled:boolean;initial?:boolean;monthlyOnly?:boolean;selectedMonths?:boolean}) {
    const viewOnly = useViewOnly()
 const [accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 return <div className="space-y-4"><label className="flex gap-3 text-sm"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} /><span>He revisado los conceptos, importes y fechas. {initial&&subscription?'Acepto pagar el importe inicial y autorizar las cuotas mensuales posteriores, sin renovación automática.':subscription?'Acepto autorizar estos cobros mensuales hasta la fecha final indicada, sin renovación automática.':'Acepto realizar este pago único.'}</span></label>
 {!enabled&&<p className="rounded-lg bg-amber-50 p-3 text-sm">Academy todavía no ha habilitado esta modalidad. No se ha cobrado ni autorizado nada. Contacta con secretaría.</p>}
 <button disabled={viewOnly || !enabled||!accepted||busy} className="rounded-lg bg-navy px-5 py-3 text-white disabled:opacity-50" onClick={async()=>{setBusy(true);setError('');try{const response=await fetch(`/api/billing/${id}/checkout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accepted,totalCents})});const result=await response.json();if(!response.ok)throw Error(result.error);if(typeof result.url!=='string'||!result.url.startsWith('https://checkout.stripe.com/'))throw Error('Enlace no válido');window.location.assign(result.url)}catch(e){setError(e instanceof Error?e.message:'No se pudo continuar');setBusy(false)}}}>{busy?'Preparando…':subscription?(initial?(selectedMonths?'Pagar cuotas y activar mensualidades':monthlyOnly?'Pagar el importe inicial y activar mensualidades':INITIAL_PAYMENT_CTA):MONTHLY_PAYMENT_CTA):'Pagar de forma segura'}</button><p role="status" className="text-sm text-red-700">{error}</p></div>
}

export function DiscardPreview({ id }: { id: string }) {
    const viewOnly = useViewOnly()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    if (viewOnly) return null
    return <div>
        <button type="button" className="min-h-11 font-semibold text-navy underline" disabled={busy} onClick={async () => {
            setBusy(true)
            try {
                const response = await fetch('/api/billing/monthly', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ discardPreview: id })
                })
                const result = await response.json()
                if (!response.ok || !result.discarded) throw Error()
                window.location.replace('/portal/pagos#payment-options')
            } catch {
                setError('No se pudo descartar esta revisión. Vuelve a Pagos y comprueba su estado.')
                setBusy(false)
            }
        }}>Descartar esta revisión y volver a elegir</button>
        {error && <p role="alert">{error}</p>}
    </div>
}
