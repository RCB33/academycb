import 'server-only'
import { requireAdmin } from '@/lib/auth'
import { adminReadAll } from '@/lib/admin-read-all'
import { buildPlayerOverview, overviewMonth, type OverviewActivity, type OverviewInput, type OverviewPayment, type OverviewRequest } from '@/lib/player-overview'
import { christmasTournaments, isAcceptedTournamentRegistration } from '@/lib/christmas-tournaments'

export async function getPlayerOverview(monthInput?:string) {
  const {supabase:db}=await requireAdmin()
  const now=new Date().toISOString(),today=new Date(now).toLocaleDateString('en-CA',{timeZone:'Europe/Madrid'})
  const [children,memberships,payments,campus,tournaments,events,requests,billing,contracts]=await Promise.all([
    adminReadAll((f,t)=>db.from('children').select('id,full_name,birth_date,birth_year,club_name,club_category,club_division,category:categories(name),team:teams(name),contacts:child_guardians(is_primary,guardian:guardians(full_name,email,phone))').is('archived_at',null).order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('academy_memberships').select('id,child_id,status,start_date,end_date,monthly_price,agreed_payment_method,payment_method,history_review_required,history_reviewed_at,plan_snapshot,plan:membership_plans(name,frequency)').order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('payments').select('id,child_id,ref_id,type,concept_code,amount,status,method,description,due_date,covered_month,paid_at,manual_receipt_allocations(amount,paid_date,method,voided_at)').order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('campus_enrollments').select('id,child_id,status,campus:campuses(name,start_date,end_date)').order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('tournament_players').select('id,child_id,status,tournament:tournaments_internal(title,start_date,end_date)').order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('event_registrations').select('id,child_id,status,campaign,tournaments,approved_amount,payment_id').order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('enrollment_requests').select('id,service,activity_name,status,accepted_child_id,linked_child_id,academy_details').in('status',['new','contacted','interested']).order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('billing_requests').select('id,child_id,mode,kind,state,expires_at,billing_request_items(payment_id),billing_request_attempts(state,billing_status,schedule_id,subscription_id)').eq('mode','live').order('id').range(f,t)),
    adminReadAll((f,t)=>db.from('academy_checkout_contracts').select('membership_id,mode,state,choice,billing_status,stripe_schedule_id,stripe_subscription_id').eq('mode','live').order('id').range(f,t)),
  ])
  const one=<T>(value:T|T[]|null)=>Array.isArray(value)?value[0]:value
  const string=(value:unknown)=>typeof value==='string'?value:''
  const receipts:OverviewPayment[]=payments.data.map(p=>({...p,amount:Number(p.amount),manual_receipt_allocations:p.manual_receipt_allocations||[]}))
  const price=(id:string)=>{
    const list=receipts.filter(p=>p.ref_id===id&&!['cancelled','refunded'].includes(p.status))
    return list.length ? list.reduce((n,p)=>n+Math.round(p.amount*100),0)/100 : null
  }
  const activities:OverviewActivity[]=[
    ...campus.data.map(c=>({id:c.id,childId:c.child_id,section:'Campus' as const,name:one(c.campus)?.name||'Campus',status:c.status,start:one(c.campus)?.start_date||null,end:one(c.campus)?.end_date||null,price:price(c.id),priceLabel:'Importe de los recibos',href:`/admin/campus?child=${c.child_id}`})),
    ...tournaments.data.map(t=>({id:t.id,childId:t.child_id,section:'Torneos' as const,name:one(t.tournament)?.title||'Torneo',status:t.status,start:one(t.tournament)?.start_date||null,end:one(t.tournament)?.end_date||null,price:price(t.id),priceLabel:'Importe de los recibos',href:'/admin/torneos'})),
    ...events.data.filter(e=>isAcceptedTournamentRegistration(e.status)).map(e=>({id:e.id,childId:e.child_id,section:'Torneos' as const,name:(e.tournaments||[]).map((id:string)=>christmasTournaments.find(t=>t.id===id)?.name||id).join(' · ')||'Torneos',status:'selected',start:null,end:e.campaign==='christmas-2026'?'2027-01-03':null,price:e.approved_amount===null?receipts.find(p=>p.id===e.payment_id)?.amount??null:Number(e.approved_amount),priceLabel:'Importe aprobado',href:`/admin/torneos/inscripciones?request=${e.id}`})),
  ]
  const pending:OverviewRequest[]=[
    ...requests.data.map(r=>({id:r.id,childId:r.accepted_child_id||r.linked_child_id,section:({academy:'Academia',campus:'Campus',tournament:'Torneos'} as Record<string,string>)[r.service]||r.service,name:r.activity_name||'Solicitud',status:r.status,href:r.service==='campus'?`/admin/campus/solicitudes?request=${r.id}`:r.service==='tournament'?`/admin/torneos/solicitudes?request=${r.id}`:`/admin/solicitudes/academia/${r.id}${r.academy_details?'':'/completar'}`})),
    ...events.data.filter(e=>['requested','proof_review'].includes(e.status)).map(e=>({id:e.id,childId:e.child_id,section:'Torneos',name:(e.tournaments||[]).map((id:string)=>christmasTournaments.find(t=>t.id===id)?.name||id).join(' · ')||'Torneos',status:e.status,href:`/admin/torneos/inscripciones?request=${e.id}`})),
  ]
  const input:OverviewInput={
    children:children.data.map(c=>({id:c.id,full_name:c.full_name,birth_date:c.birth_date,birth_year:c.birth_year,club_name:c.club_name,club_category:c.club_category,club_division:c.club_division,category:one(c.category)?.name||'',team:one(c.team)?.name||'',guardians:c.contacts.flatMap(link=>{const g=one(link.guardian);return g?[{name:g.full_name||'',email:g.email||'',phone:g.phone||'',primary:link.is_primary===true}]:[]})})),
    memberships:memberships.data.map(m=>({...m,monthly_price:m.monthly_price===null?null:Number(m.monthly_price),name:string(m.plan_snapshot?.name)||one(m.plan)?.name||'Plan sin nombre',frequency:string(m.plan_snapshot?.frequency)||one(m.plan)?.frequency||'',plus:typeof m.plan_snapshot?.plus==='number'?m.plan_snapshot.plus:typeof m.plan_snapshot?.plus==='boolean'?(m.plan_snapshot.plus?50:0):null})),
    payments:receipts,activities,requests:pending,
    billing:billing.data.map(b=>({...b,paymentIds:b.billing_request_items.map(i=>i.payment_id),attempts:b.billing_request_attempts.map(a=>({state:a.state,billing_status:a.billing_status,hasSubscription:Boolean(a.schedule_id||a.subscription_id)}))})),
    contracts:contracts.data.map(c=>({...c,hasSubscription:Boolean(c.stripe_schedule_id||c.stripe_subscription_id)})),
  }
  return buildPlayerOverview(input,overviewMonth(monthInput,today),today,now)
}
