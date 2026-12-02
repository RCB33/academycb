import { receiptBalance, type ReceiptAllocation } from './receipt-balance'
import { isCurrentPlace } from './workspace-summary'

export type OverviewChild = { id:string; full_name:string; birth_date:string|null; birth_year:number|null; club_name:string|null; club_category:string|null; club_division:string|null; category:string; team:string; guardians:{name:string;email:string;phone:string;primary:boolean}[] }
export type OverviewMembership = { id:string;child_id:string;status:string;start_date:string;end_date:string|null;monthly_price:number|null;agreed_payment_method:string|null;payment_method:string|null;history_review_required:boolean;history_reviewed_at:string|null;name:string;frequency:string;plus:number|null }
export type OverviewPayment = {id:string;child_id:string|null;ref_id:string|null;type:string;concept_code:string|null;amount:number;status:string;method:string|null;description:string|null;due_date:string|null;covered_month:string|null;paid_at:string|null;manual_receipt_allocations:ReceiptAllocation[]}
export type OverviewActivity = {id:string;childId:string;section:'Campus'|'Torneos';name:string;status:string;start:string|null;end:string|null;price:number|null;priceLabel:string;href:string}
export type OverviewRequest = {id:string;childId:string|null;section:string;name:string;status:string;href:string}
export type OverviewBilling = {id:string;child_id:string;mode:string;kind:string;state:string;expires_at:string;paymentIds:string[];attempts:{state:string;billing_status:string;hasSubscription:boolean}[]}
export type OverviewContract = {membership_id:string;mode:string;state:string;choice:string;billing_status:string;hasSubscription:boolean}
export type OverviewInput = {children:OverviewChild[];memberships:OverviewMembership[];payments:OverviewPayment[];activities:OverviewActivity[];requests:OverviewRequest[];billing:OverviewBilling[];contracts:OverviewContract[]}
export type ReviewFlag = {label:string;href:string}
export type OverviewRow = OverviewChild & {
  sections:string[];plans:{id:string;name:string;price:number|null;method:string;plus:number|null;start:string;end:string|null}[]
  activities:OverviewActivity[];requests:OverviewRequest[];methods:string[]
  stripe:{state:'automatic'|'pending'|'attention'|'ended'|'none';label:string;detail:string}
  monthTotal:number;monthPaid:number;monthPending:number;due:number;future:number;undated:number;reviewAmount:number;nextDate:string|null
  state:'due'|'review'|'current'|'empty';flags:ReviewFlag[];lastPayment:{date:string|null;amount:number;method:string}|null
  receipts:{id:string;name:string;period:string;due:string|null;amount:number;paid:number;remaining:number;status:string;method:string;underReview:boolean}[]
}
export type PlayerOverview = {month:string;today:string;updatedAt:string;rows:OverviewRow[];unlinkedRequests:number;unlinkedPayments:number}

export function paymentMethodName(method:string|null|undefined) {
  const names:Record<string,string> = {cash:'Efectivo',efectivo:'Efectivo',stripe:'Tarjeta · Stripe',card:'Tarjeta',tarjeta:'Tarjeta',transfer:'Transferencia',transferencia:'Transferencia',bank_transfer:'Transferencia',bizum:'Bizum',external_card:'Tarjeta externa'}
  return method ? names[method] || 'Otro método registrado' : 'Por revisar'
}
export function overviewMonth(input:string|undefined,today:string) {
  return input && /^20\d{2}-(0[1-9]|1[0-2])$/.test(input) ? input : today.slice(0,7)
}
const cents = (value:number) => Math.round(value * 100)
const sum = <T>(items:T[],value:(item:T)=>number) => items.reduce((n,item)=>n+cents(value(item)),0)/100
const receiptPeriod = (p:OverviewPayment) => p.covered_month || p.due_date?.slice(0,7) || ''
const openStates = ['new','contacted','interested','requested','proof_review']

export function overviewStripe(childId:string,payments:OverviewPayment[],memberships:OverviewMembership[],billing:OverviewBilling[],contracts:OverviewContract[],now:string):OverviewRow['stripe'] {
  const ids=new Set(payments.map(p=>p.id)),memberIds=new Set(memberships.map(m=>m.id))
  const requests=billing.filter(b=>b.mode==='live' && b.kind==='subscription' && (b.paymentIds.some(id=>ids.has(id)) || b.child_id===childId))
  const legacy=contracts.filter(c=>c.mode==='live'&&memberIds.has(c.membership_id)&&c.choice==='monthly')
  if(requests.some(b=>!['cancelled','completed'].includes(b.state)&&b.attempts.some(a=>!['expired','cancelled'].includes(a.state)&&a.billing_status==='attention')) || legacy.some(c=>c.state==='active'&&c.billing_status==='attention')) return {state:'attention',label:'Stripe · revisar',detail:'Hay una incidencia de cobro registrada.'}
  if(requests.some(b=>b.state==='active'&&b.attempts.some(a=>a.state==='active'&&['active','scheduled'].includes(a.billing_status)&&a.hasSubscription)) || legacy.some(c=>c.state==='active'&&['active','scheduled'].includes(c.billing_status)&&c.hasSubscription)) return {state:'automatic',label:'Automático autorizado',detail:'Autorización registrada en Stripe. No implica que todos los recibos estén pagados.'}
  if(requests.some(b=>b.state==='cancelling')) return {state:'pending',label:'Cancelación en curso',detail:'Revisa el enlace de pago antes de crear otro.'}
  if(requests.some(b=>['ready','processing','active'].includes(b.state)) || legacy.some(c=>['creating','open','active'].includes(c.state))) {
    const expired=requests.length>0&&requests.filter(b=>['ready','processing','active'].includes(b.state)).every(b=>b.state==='ready'&&b.expires_at<now)
    return {state:'pending',label:expired?'Enlace caducado':'Pendiente de autorización',detail:'No consta una suscripción automática activa para este jugador.'}
  }
  if(memberships.some(m=>m.agreed_payment_method==='stripe'||m.payment_method==='stripe')) return {state:'pending',label:'Stripe sin activar',detail:'Tarjeta acordada, sin autorización automática activa registrada.'}
  if(requests.length||legacy.length) return {state:'ended',label:'Sin automatización activa',detail:'Los enlaces anteriores han terminado o se han cancelado.'}
  return {state:'none',label:'Sin automatización',detail:'No hay una suscripción Stripe registrada.'}
}

export function buildPlayerOverview(input:OverviewInput,month:string,today:string,now:string):PlayerOverview {
  const monthEnd=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10)
  const currentIds=new Set(input.children.map(c=>c.id))
  const rows=input.children.map(c=>{
    const href=`/admin/crm/alumnos/${c.id}`,financeHref=href+'?tab=finance#player-tabs'
    const allMemberships=input.memberships.filter(m=>m.child_id===c.id)
    const members=allMemberships.filter(m=>isCurrentPlace(m.status,m.end_date,today))
    const allPayments=input.payments.filter(p=>p.child_id===c.id)
    const usable=allPayments.filter(p=>!['cancelled','refunded'].includes(p.status))
    const historyIds=new Set(allMemberships.filter(m=>m.history_review_required&&!m.history_reviewed_at).map(m=>m.id))
    const underReview=(p:OverviewPayment)=>Boolean(p.ref_id&&historyIds.has(p.ref_id))
    const open=usable.filter(p=>receiptBalance(p).remaining>0&&!underReview(p))
    const monthPayments=usable.filter(p=>receiptPeriod(p)===month&&!underReview(p))
    const due=sum(open.filter(p=>p.due_date&&p.due_date<=today),p=>receiptBalance(p).remaining)
    const future=open.filter(p=>p.due_date&&p.due_date>today).sort((a,b)=>a.due_date!.localeCompare(b.due_date!))
    const undated=sum(open.filter(p=>!p.due_date),p=>receiptBalance(p).remaining)
    const reviewAmount=sum(usable.filter(underReview),p=>receiptBalance(p).remaining)
    const activities=input.activities.filter(a=>a.childId===c.id&&isCurrentPlace(a.status,a.end,today))
    const requests=input.requests.filter(r=>r.childId===c.id&&openStates.includes(r.status))
    const flags:ReviewFlag[]=[]
    const flag=(label:string,target=href)=>flags.push({label,href:target})
    if(!c.birth_date)flag('Falta fecha de nacimiento')
    if(!c.guardians.length)flag('Sin tutor vinculado',href+'#tutores')
    else {
      if(!c.guardians.some(g=>g.phone.trim()))flag('Falta teléfono de contacto',href+'#tutores')
      if(!c.guardians.some(g=>g.email.trim()))flag('Falta email de contacto',href+'#tutores')
    }
    if(!c.category&&members.length)flag('Categoría sin asignar')
    if(members.some(m=>m.monthly_price===null))flag('Tarifa Academy sin registrar',href+'#inscripciones')
    if(members.some(m=>!m.agreed_payment_method))flag('Forma de pago sin confirmar',href+'#inscripciones')
    if(historyIds.size)flag('Historial de pagos por revisar',financeHref)
    if(undated>0)flag('Recibos sin vencimiento',financeHref)
    const expected=allMemberships.filter(m=>isCurrentPlace(m.status,m.end_date,month+'-01')&&m.start_date<=monthEnd&&['mensual','monthly'].includes(m.frequency))
    const missingMonth=expected.some(m=>!usable.some(p=>p.type==='academy'&&p.ref_id===m.id&&p.concept_code==='monthly'&&receiptPeriod(p)===month)&&!input.contracts.some(k=>k.mode==='live'&&k.membership_id===m.id&&k.choice==='full'&&['active','completed'].includes(k.state)))
    if(missingMonth)flag('Cuota del mes sin recibo',financeHref)
    const stripe=overviewStripe(c.id,allPayments,members,input.billing,input.contracts,now)
    if(stripe.state==='attention'||stripe.state==='pending')flag(stripe.label,`/admin/finanzas/solicitudes?child_id=${c.id}`)
    for(const r of requests)flag(`${r.section}: ${r.status==='proof_review'?'justificante por revisar':'solicitud por validar'}`,r.href)
    const history=usable.flatMap(p=>p.manual_receipt_allocations.length ? p.manual_receipt_allocations.filter(a=>!a.voided_at&&Number(a.amount)>0).map(a=>({date:a.paid_date,amount:Number(a.amount),method:paymentMethodName(a.method)})) : p.status==='paid'&&p.amount>0 ? [{date:p.paid_at?.slice(0,10)||null,amount:p.amount,method:paymentMethodName(p.method)}] : []).sort((a,b)=>(b.date||'').localeCompare(a.date||''))
    const methods=[...new Set(members.map(m=>m.agreed_payment_method ? paymentMethodName(m.agreed_payment_method) : m.payment_method ? `${paymentMethodName(m.payment_method)} · por confirmar` : 'Por revisar'))]
    return {...c,sections:[...new Set([...(members.length?['Academia']:[]),...activities.map(a=>a.section)])],
      plans:members.map(m=>({id:m.id,name:m.name,price:m.monthly_price,method:m.agreed_payment_method?paymentMethodName(m.agreed_payment_method):'Por revisar',plus:m.plus,start:m.start_date,end:m.end_date})),activities,requests,methods,stripe,
      monthTotal:sum(monthPayments,p=>p.amount),monthPaid:sum(monthPayments,p=>Math.min(p.amount,receiptBalance(p).paid)),monthPending:sum(monthPayments,p=>receiptBalance(p).remaining),due,
      future:sum(future,p=>receiptBalance(p).remaining),undated,reviewAmount,nextDate:future[0]?.due_date||null,
      state:(due>0?'due':undated>0||historyIds.size>0||missingMonth||stripe.state==='attention'?'review':usable.length?'current':'empty') as OverviewRow['state'],
      flags,lastPayment:history[0]||null,
      receipts:allPayments.map(p=>({id:p.id,name:p.description||({academy:'Academia',campus:'Campus',tournament:'Torneos',shop:'Tienda'}[p.type]||'Recibo'),period:receiptPeriod(p),due:p.due_date,amount:p.amount,paid:receiptBalance(p).paid,remaining:receiptBalance(p).remaining,status:p.status,method:paymentMethodName(p.method),underReview:underReview(p)})).sort((a,b)=>(b.due||'').localeCompare(a.due||'')||a.id.localeCompare(b.id)),
    }
  }).sort((a,b)=>a.full_name.localeCompare(b.full_name,'es')||a.id.localeCompare(b.id))
  return {month,today,updatedAt:now,rows,unlinkedRequests:input.requests.filter(r=>openStates.includes(r.status)&&(!r.childId||!currentIds.has(r.childId))).length,unlinkedPayments:input.payments.filter(p=>!p.child_id&&!['cancelled','refunded'].includes(p.status)).length}
}
