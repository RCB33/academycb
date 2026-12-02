'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireWorkerAccess } from '@/lib/worker-access'
import { onboardAcceptedFamily } from '@/lib/enrollment-onboarding'
import { deliverRegistrationEmails } from '@/lib/registration-email'

const schema = z.object({
  id:z.string().uuid(),kind:z.enum(['event','campus','travel']),
  amount:z.number().finite().min(0).max(10000),expected_amount:z.number().nullable(),
  reviewed:z.literal(true),note:z.string().trim().max(1500),
  campus_id:z.string().uuid().optional(),deadline:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  selections:z.array(z.string().max(100)).min(1).max(3).optional(),
  version:z.string().length(64).optional(),total_cents:z.number().int().positive().optional(),plan:z.enum(['monthly','two']).optional(),
})
export async function acceptSectionRegistration(input:unknown) {
  let accepted=false
  try {
    const value=schema.parse(input)
    const {user,admin}=await requireWorkerAccess(value.kind==='campus'?'campus':'tournaments')
    const {data:childId,error}=await admin.rpc('accept_section_registration',{
      actor_input:user.id,kind_input:value.kind,request_input:value.id,review_input:value,
    })
    if(error) throw new Error(error.message)
    accepted=true
    let notice=''
    if(value.kind!=='event') {
      const {data:r,error:readError}=await admin.from('enrollment_requests').select('email,campus_details,tournament_details').eq('id',value.id).single()
      if(readError||!r) throw new Error('No se pudo revisar el acceso familiar.')
      const access=await onboardAcceptedFamily(childId,r.email)
      const column=value.kind==='campus'?'campus_details':'tournament_details'
      const {error:saveError}=await admin.from('enrollment_requests').update({[column]:{...(r[column]||{}),onboarding:{access:access.status||'needs_review'}}}).eq('id',value.id)
      if(saveError) throw new Error('No se pudo guardar el estado del acceso familiar.')
      notice=access.error||''
    }
    await deliverRegistrationEmails(value.kind==='event'?'event':'enrollment',value.id)
    return {success:true,message:notice||'Plaza aceptada. Se ha solicitado el envío de la confirmación. El pago queda pendiente; no hace falta otra aprobación de Karen.'}
  } catch(e) {
    const message=e instanceof Error?e.message:'No se pudo aceptar la plaza.'
    return accepted?{success:true,message:`La plaza ya está aceptada. Revisa el acceso o el envío del correo con administración: ${message}`}:{error:message}
  } finally {
    for(const path of ['/equipo','/admin/campus','/admin/torneos','/admin/solicitudes','/portal','/torneos/inscripcion'])revalidatePath(path,'layout')
  }
}
