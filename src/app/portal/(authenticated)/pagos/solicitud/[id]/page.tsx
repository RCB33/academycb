import { getAdminView } from '@/lib/admin-view'
import { requireUser } from '@/lib/auth'
import { notFound } from 'next/navigation'
import { stripeCheckoutMode } from '@/lib/stripe-availability'
import { billingItemLabel,billingParts,billingMonthly,billingLabels,billingSummary,euros,type BillingRequest } from '@/lib/billing-request'
import { AcceptBilling, DiscardPreview } from './accept'
import { ConfirmationRefresh } from '@/app/admin/stripe/confirmation-refresh'
import Link from 'next/link'
export default async function BillingRequestPage({params}:{params:Promise<{id:string}>}) {
 const {id}=await params
 if(!/^[0-9a-f-]{36}$/i.test(id))notFound()
 const {supabase}=await requireUser()
 const {data,error}=await supabase.from('billing_requests').select('*,billing_request_items(*),billing_request_attempts(id,state,billing_status)').eq('id',id).single()
 const view=await getAdminView('parents')
 if(error||!data||(view&&data.guardian_id!==view.selectedId))notFound()
 const r=data as BillingRequest
 const {initial,recurring,initialCents}=billingParts(r)
 const mode=await stripeCheckoutMode()
 const enabled=r.kind==='subscription'&&mode===r.mode&&(mode==='test'||process.env.STRIPE_RECURRING_PAYMENTS_ENABLED==='true')
 // Request-time expiry on this authenticated, dynamic server page.
 // eslint-disable-next-line react-hooks/purity
 const expired=new Date(r.expires_at).getTime()<=Date.now()
 return <main className="mx-auto max-w-2xl space-y-6 rounded-2xl border bg-white p-6"><p className="text-sm text-slate-500">Academy Costa Brava · Pago con tarjeta</p><h1 className="text-2xl font-bold">{r.title}</h1>{r.mode==='test'&&<p className="bg-amber-50 p-3">PRUEBA: usa solo tarjetas de prueba, nunca datos bancarios reales.</p>}<p>{billingSummary(r, expired && r.state==='ready')}</p><p className="font-semibold">Estado: {billingLabels[r.state]||r.state}{expired&&r.state==='ready'?' · Enlace caducado':''}</p>
 {r.source==='parent_monthly' && r.state==='ready' && recurring.some(i=>i.snapshot.due_date && i.due_date<i.snapshot.due_date) &&
  <p className="rounded-xl bg-amber-100 p-4 font-semibold">Has elegido adelantar el cobro de una o más cuotas. Comprueba el calendario o cambia la selección antes de autorizar.</p>}
 {r.source==='parent_monthly' && billingMonthly(r).length>0 && r.state==='ready' && !expired && <p className="rounded-xl bg-blue-50 p-4 font-semibold">Próximo cobro automático: {billingMonthly(r)[0].due_date} · {euros(billingMonthly(r)[0].amount_cents)}</p>}
 {r.state==='ready' && !expired && initial.length===0 && r.source==='parent_monthly' && <p className="rounded-xl bg-emerald-50 p-4 font-semibold">Pagas ahora: {euros(0)}. Solo autorizas las próximas mensualidades.</p>}
 {r.state==='ready' && !expired && initial.length>0&&<p className="rounded-xl bg-amber-50 p-4 text-xl font-bold">Pagas ahora: {euros(initialCents)}</p>}
 <ul className="divide-y">{[...r.billing_request_items].sort((a,b)=>a.position-b.position).map(i=><li key={i.payment_id} className="flex justify-between gap-4 py-3 text-sm"><span>{billingItemLabel(i)}<span className="block text-slate-500">{i.phase==='initial'?(r.source==='parent_monthly'?'Pago inicial · '+i.snapshot.covered_month:'Primer pago'):i.due_date}</span></span><strong>{euros(i.amount_cents)}</strong></li>)}</ul><p className="text-xl font-bold">Total de todos los recibos: {euros(r.total_cents)}</p>
 {['ready','processing'].includes(r.state)&&!expired&&<AcceptBilling id={r.id} totalCents={Number(r.total_cents)} initial={initial.length>0} selectedMonths={r.source==='admin_monthly'} monthlyOnly={r.source==='parent_monthly'} subscription={r.kind==='subscription'&&recurring.length>0} enabled={enabled} />}
 {r.state==='active'&&<p>Tarjeta autorizada. Cada cuota aparecerá pagada únicamente cuando Stripe confirme el cobro. Para modificar o cancelar los cobros futuros, contacta con secretaría.</p>}
 {data.billing_request_attempts?.some((a:{billing_status:string})=>a.billing_status==='attention')&&<p role="alert" className="rounded bg-amber-50 p-3">Hay una cuota que requiere atención. Contacta con Academy; no contrates otra suscripción.</p>}
 {r.source==='parent_monthly' && r.state==='ready' && !expired && !view && !data.billing_request_attempts?.length && <DiscardPreview id={r.id} />}
 <ConfirmationRefresh pending={r.state==='processing'} /><Link className="block underline" href="/portal/pagos">Volver a mis pagos</Link></main>
}
