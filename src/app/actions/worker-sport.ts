'use server'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireWorkerAccess } from '@/lib/worker-access'
import { getWorkerTournaments } from '@/lib/worker-workspace'

const ReviewSchema=z.object({id:z.string().uuid(),source:z.enum(['event','request','nomination','player']),status:z.enum(['pending','validated','declined']),team:z.string().trim().max(100),note:z.string().trim().max(1500),documents_checked:z.boolean()})
export async function saveSportReview(input:z.infer<typeof ReviewSchema>) {
    try {
        const {admin,user}=await requireWorkerAccess('tournaments')
        const parsed=ReviewSchema.safeParse(input)
        if(!parsed.success) return {error:'Revisa los datos de validación.'}
        const {id,source,...fields}=parsed.data
        const values={...fields,updated_by:user.id,updated_at:new Date().toISOString()}
        if(source==='nomination') {
            const {data,error}=await admin.from('tournament_sport_entries').update(values).eq('id',id).not('child_id','is',null).select('id').single()
            if(error||!data) throw new Error('No se pudo guardar la convocatoria.')
        } else {
            const table=source==='event'?'event_registrations':source==='player'?'tournament_players':'enrollment_requests'
            let query=admin.from(table).select('id').eq('id',id)
            if(source==='request') query=query.eq('service','tournament').neq('status','lost')
            if(source==='event'||source==='player') query=query.neq('status','cancelled')
            const {data,error}=await query.single()
            if(error||!data) throw new Error('La solicitud no está disponible.')
            const column=source==='event'?'registration_id':source==='player'?'player_id':'request_id'
            const saved=await admin.from('tournament_sport_entries').upsert({[column]:id,...values},{onConflict:column})
            if(saved.error) throw new Error('No se pudo guardar la validación.')
        }
        revalidatePath('/equipo/torneos')
        revalidatePath('/admin/torneos/inscripciones')
        revalidatePath('/admin/torneos/solicitudes')
        return {success:true}
    } catch(error) {return {error:error instanceof Error?error.message:'No se pudo guardar.'}}
}
export async function nominateAcademyPlayer(input:{child_id:string;tournament_key:string}) {
    try {
        const {admin,user}=await requireWorkerAccess('academy')
        await requireWorkerAccess('tournaments')
        const parsed=z.object({child_id:z.string().uuid(),tournament_key:z.string().min(1).max(80)}).safeParse(input)
        if(!parsed.success) return {error:'Selecciona jugador y torneo.'}
        const {data:child,error}=await admin.from('children').select('id,academy_memberships!inner(id)').eq('id',parsed.data.child_id).is('archived_at',null).eq('academy_memberships.status','active').single()
        const tournament=(await getWorkerTournaments()).find(t=>t.id===parsed.data.tournament_key)
        if(error||!child||!tournament||tournament.status==='closed') return {error:'El jugador o el torneo ya no está disponible.'}
        const saved=await admin.from('tournament_sport_entries').insert({...parsed.data,updated_by:user.id})
        if(saved.error) return {error:saved.error.code==='23505'?'Este jugador ya está convocado a ese torneo.':'No se pudo guardar la convocatoria.'}
        revalidatePath('/equipo/torneos')
        revalidatePath('/admin/torneos/inscripciones')
        revalidatePath('/admin/torneos/solicitudes')
        return {success:true}
    } catch(error) {return {error:error instanceof Error?error.message:'No se pudo convocar.'}}
}
