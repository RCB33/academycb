import 'server-only'
import { academyPaymentMessage } from '@/lib/enrollment-payment'
import { stripeCheckoutMode } from '@/lib/stripe-availability'
import { createHash } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { academyQuote, academyEquipmentSelection, campusAvailability, campusOfferSchema, groupSchema, planSchema, tournamentProgramSchema, type AcademyOffer, type CampusOffer, type TournamentOffer } from '@/lib/offering'

// Explicit projections: public consumers never receive staff, families or bank secrets.
export const groupColumns='id,name,schedule,category_id,max_players,status,public_offer,updated_at'
export const planColumns='id,name,description,price,enrollment_fee,sessions_per_week,season_start,season_end,is_active,updated_at'
export const campusColumns='id,name,start_date,end_date,location,schedule,status,public_program,updated_at'
export function offeringVersion(value:unknown) { return createHash('sha256').update(JSON.stringify(value)).digest('hex') }

export async function getAcademyOffer(includeUnpublished=false):Promise<AcademyOffer> {
  const db=createAdminClient()
  const [groups,plans,equipment]=await Promise.all([
    db.from('teams').select(groupColumns).not('public_offer','is',null).order('created_at').order('id'),
    db.from('membership_plans').select(planColumns).not('sessions_per_week','is',null).order('sort_order').order('id'),
    db.from('store_products').select('id,name,price,sizes,size_guide_url').eq('id','08233f36-e02a-435d-a4f3-b853ccd21018').eq('is_active',true).eq('variant_type','size').maybeSingle(),
  ])
  if(groups.error||plans.error||equipment.error) throw new Error('No se pudo cargar la oferta de Academia. Inténtalo de nuevo.')
  // Private/inactive drafts need not satisfy the published offer schema. Filter
  // them before parsing so an incomplete internal plan cannot break registration.
  const result={
    equipment:equipment.data?{...equipment.data,price:Number(equipment.data.price)}:null,
    groups:(groups.data||[]).filter(g=>includeUnpublished||(g.status==='active'&&g.public_offer?.published===true)).map(g=>({...groupSchema.parse(g),id:g.id,updated_at:g.updated_at})).sort((a,b)=>a.public_offer.order-b.public_offer.order),
    plans:(plans.data||[]).filter(p=>includeUnpublished||p.is_active===true).map(p=>({...planSchema.parse({...p,description:p.description||''}),id:p.id,updated_at:p.updated_at})),
  }
  return {...result,version:offeringVersion({...result,first_month_policy:'january-2027-through-08'}),recurring_available:process.env.STRIPE_RECURRING_PAYMENTS_ENABLED==='true'&&!!(await stripeCheckoutMode())}
}
export async function getCampusOffers(includeUnpublished=false):Promise<CampusOffer[]> {
  const {data,error}=await createAdminClient().from('campuses').select(campusColumns).not('public_program','is',null).order('start_date')
  if(error) throw new Error('No se pudo cargar la oferta de Campus.')
  return (data||[]).filter(c=>includeUnpublished||c.status==='published').map(c=>({...campusOfferSchema.parse(c),id:c.id,updated_at:c.updated_at}))
}
export async function getCampusOffer(id?:string) {
  const campuses=(await getCampusOffers()).filter(c => campusAvailability(c.public_program).weeks.length > 0)
  return id?campuses.find(c=>c.id===id):campuses.find(c=>c.end_date>=new Date().toISOString().slice(0,10))
}
export async function getTournamentOffer():Promise<TournamentOffer> {
  const {data,error}=await createAdminClient().from('event_campaign_settings').select('public_program,updated_at').eq('id','christmas-2026').single()
  if(error||!data) throw new Error('No se pudo cargar la oferta de Torneos.')
  return {...tournamentProgramSchema.parse(data.public_program),version:data.updated_at}
}
export async function academySelection(input:{plan_id:string;group_id:string;second_group_id?:string;start_date:string;plus:boolean;offer_version:string;payment_choice:string;equipment_ack?:string;equipment_owns?:string;equipment_size?:string;equipment_foot_size?:string},birthDate:string) {
  if(!['cash','monthly_card'].includes(input.payment_choice)) throw new Error(academyPaymentMessage)
  const offer=await getAcademyOffer()
  if(input.offer_version!==offer.version) throw new Error('Los horarios o precios han cambiado. Recarga y revisa tu selección antes de enviarla.')
  const plan=offer.plans.find(p=>p.id===input.plan_id)
  const group=offer.groups.find(g=>g.id===input.group_id)
  const second=offer.groups.find(g=>g.id===input.second_group_id)
  if(!plan||!group) throw new Error('Selecciona un plan y un grupo disponibles.')
  if(plan.sessions_per_week===2&&(!second||second.id===group.id||second.public_offer.kind!=='sunday'||group.public_offer.kind==='sunday')) throw new Error('El plan de dos sesiones incluye un grupo entre semana y otro el domingo.')
  if(plan.sessions_per_week===1&&input.second_group_id) throw new Error('El plan seleccionado incluye una sesión semanal.')
  const groups=plan.sessions_per_week===2?[group,second!]:[group]
  for(const g of groups) {
    const {birth_from,birth_to}=g.public_offer
    const year=Number(birthDate.slice(0,4))
    if(birth_from!==null&&birth_to!==null&&(year<birth_from||year>birth_to)) throw new Error(`${g.name}: grupo para nacidos entre ${birth_from} y ${birth_to}.`)
  }
  const equipment=academyEquipmentSelection(offer.equipment,input)
  return {version:offer.version,plan,groups,start_date:input.start_date,payment_choice:input.payment_choice,equipment,quote:academyQuote(plan,input.start_date,input.plus,equipment.price)}
}
