import 'server-only'
import type { SectionAcceptance } from '@/lib/section-acceptance'
import { offerTournamentQuote, tournamentProgramSchema } from '@/lib/offering'
import { adminReadAll } from '@/lib/admin-read-all'
import { requireWorkerAccess } from '@/lib/worker-access'
import { christmasTournaments } from '@/lib/christmas-tournaments'

export type SportReview = { id?: string; status: string; team: string; note: string; documents_checked: boolean; updated_at?: string }
export type SportApplicant = { id: string; source: 'event'|'request'|'nomination'|'player'; name: string; birth: string; category: string; club: string; guardian: string; phone: string; email: string; tournaments: string; imageConsent: boolean|null; review?: SportReview; acceptance?:SectionAcceptance; selections?:{id:string;name:string}[] }
const text = (value: unknown) => typeof value === 'string' ? value : ''
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {}

export async function getWorkerAcademyPlayers() {
    const { admin } = await requireWorkerAccess('academy')
    const { data } = await adminReadAll((from,to) => admin.from('children')
        .select('id,full_name,birth_date,birth_year,club_name,club_category,club_division,academy_memberships!inner(id)')
        .is('archived_at',null).eq('academy_memberships.status','active').order('full_name').order('id').range(from,to))
    return data.map(c => ({id:c.id,full_name:c.full_name,birth_date:c.birth_date,birth_year:c.birth_year,club_name:c.club_name,club_category:c.club_category,club_division:c.club_division}))
}
export async function getWorkerTournaments() {
    const { admin } = await requireWorkerAccess('tournaments')
    const {data} = await adminReadAll((from,to) => admin.from('tournaments_internal').select('id,title,start_date,end_date,location,status').order('start_date').order('id').range(from,to))
    return [...christmasTournaments.map(t=>({id:t.id,title:t.name,start_date:t.date,end_date:null,location:t.location,status:'open'})),...data]
}
export async function getSportApplicants(): Promise<SportApplicant[]> {
    const {admin} = await requireWorkerAccess('tournaments')
    const [events,requests,entries,children,tournaments,roster] = await Promise.all([
        adminReadAll((from,to)=>admin.from('event_registrations').select('id,details,tournaments,status,quoted_amount,approved_amount').neq('status','cancelled').order('id').range(from,to)),
        adminReadAll((from,to)=>admin.from('enrollment_requests').select('id,child_name,birth_date,guardian_name,phone,email,activity_name,accepted_child_id,tournament_details,status').eq('service','tournament').neq('status','lost').order('id').range(from,to)),
        adminReadAll((from,to)=>admin.from('tournament_sport_entries').select('id,registration_id,request_id,player_id,child_id,tournament_key,status,team,note,documents_checked,updated_at').order('id').range(from,to)),
        // Only children in a nomination are projected; no Academy directory leakage
        // to workers who have Torneos but not Academy.
        adminReadAll((from,to)=>admin.from('tournament_sport_entries').select('id,child:children(full_name,birth_date,club_name,club_category)').not('child_id','is',null).order('id').range(from,to)),
        getWorkerTournaments(),
        adminReadAll((from,to)=>admin.from('tournament_players').select('id,tournament_id,child_id,child:children(full_name,birth_date,club_name,club_category),team:teams(name)').neq('status','cancelled').order('id').range(from,to)),
    ])
    const review = (entry: typeof entries.data[number] | undefined): SportReview|undefined => entry ? {id:entry.id,status:entry.status,team:entry.team,note:entry.note,documents_checked:entry.documents_checked,updated_at:entry.updated_at} : undefined
    const eventRows:SportApplicant[] = events.data.map(r=>{
        const d=object(r.details)
        const snapshot=tournamentProgramSchema.safeParse(d.offer_snapshot)
        const quote=snapshot.success?offerTournamentQuote(r.tournaments,d.owns_kit===true,snapshot.data):null
        return {id:r.id,source:'event',acceptance:{kind:'event',status:r.status,amount:Number(r.approved_amount??r.quoted_amount),breakdown:quote?`Torneos: ${quote.tournaments.toFixed(2)} € · Equipación prevista: ${quote.kit.toFixed(2)} €`:'Revisa el importe y la equipación solicitada.'},selections:r.tournaments.map((id:string)=>({id,name:tournaments.find(t=>t.id===id)?.title||id})),name:text(d.child_name),birth:text(d.birth_date),category:text(d.category),club:text(d.club),guardian:text(d.guardian_name),phone:text(d.phone),email:text(d.email),imageConsent:typeof d.image_consent==='boolean'?d.image_consent:null,tournaments:r.tournaments.map((id:string)=>tournaments.find(t=>t.id===id)?.title||id).join(' · '),review:review(entries.data.find(e=>e.registration_id===r.id))}
    })
    const requestRows:SportApplicant[] = requests.data.map(r=>{
        const d=object(r.tournament_details)
        return {id:r.id,source:'request',acceptance:typeof d.total_cents==='number'&&typeof d.offer_version==='string'?{kind:'travel',status:r.status,amount:d.total_cents/100,version:d.offer_version,plan:text(d.plan_choice),breakdown:`Plan: ${d.plan_choice==='two'?'dos pagos':'mensualidades'} por transferencia · Cuotas: ${Array.isArray(d.installments_cents)?d.installments_cents.map(v=>(Number(v)/100).toFixed(2)+' €').join(' + '):'Revisar'}`} :undefined,name:r.child_name,birth:r.birth_date,category:'',club:text(d.club),guardian:r.guardian_name,phone:r.phone,email:r.email,imageConsent:typeof d.image_consent==='boolean'?d.image_consent:null,tournaments:r.activity_name||text(object(d.tournament).title),review:review(entries.data.find(e=>e.request_id===r.id))}
    })
    const nominations:SportApplicant[] = entries.data.filter(e=>e.child_id).map(e=>{
        const row=children.data.find(c=>c.id===e.id)?.child
        const child=(Array.isArray(row)?row[0]:row)
        return {id:e.id,source:'nomination',name:child?.full_name||'Jugador',birth:child?.birth_date||'',category:child?.club_category||'',club:child?.club_name||'',guardian:'',phone:'',email:'',imageConsent:null,tournaments:tournaments.find(t=>t.id===e.tournament_key)?.title||e.tournament_key||'',review:review(e)}
    })
    const rosterRows:SportApplicant[] = roster.data.filter(r=>!requests.data.some(request=>request.accepted_child_id===r.child_id && object(object(request.tournament_details).tournament).id===r.tournament_id)).map(r=>{
        const child=Array.isArray(r.child)?r.child[0]:r.child
        return {id:r.id,source:'player',name:child?.full_name||'Jugador',birth:child?.birth_date||'',category:child?.club_category||'',club:child?.club_name||'',guardian:'',phone:'',email:'',imageConsent:null,tournaments:tournaments.find(t=>t.id===r.tournament_id)?.title||'Torneo',review:review(entries.data.find(e=>e.player_id===r.id))}
    })
    return [...eventRows,...requestRows,...nominations,...rosterRows].sort((a,b)=>a.name.localeCompare(b.name,'es'))
}
export async function getWorkerCampus() {
    const {admin} = await requireWorkerAccess('campus')
    const {data} = await adminReadAll((from,to)=>admin.from('campus_enrollments').select('id,status,tshirt_size,emergency_contact,emergency_phone,campus:campuses(name,start_date,end_date,location),child:children(full_name,birth_date,club_category)').order('id').range(from,to))
    return data
}
