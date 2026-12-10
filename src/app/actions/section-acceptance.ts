'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireWorkerAccess } from '@/lib/worker-access'
import { onboardAcceptedFamily } from '@/lib/enrollment-onboarding'
import { deliverRegistrationEmails } from '@/lib/registration-email'

import type { ContactContext } from '@/lib/section-contact-types'

const kind = z.enum(['event','campus','travel'])
const email = z.string().trim().email().max(254).toLowerCase()
const phone = z.string().trim().min(6).max(25)
const contacts = z.object({
  revision:z.string().length(32), confirmed:z.literal(true), otherFamily:z.boolean(),
  name:z.string().trim().min(2).max(150), email,email2:z.union([email,z.literal('')]),
  phone,phone2:z.union([phone,z.literal('')]),
})

export async function getSectionContacts(section:unknown, request:unknown):Promise<{context?:ContactContext;error?:string}> {
  try {
    const k=kind.parse(section), id=z.string().uuid().parse(request)
    const {user,admin}=await requireWorkerAccess(k==='campus'?'campus':'tournaments')
    const {data,error}=await admin.rpc('section_contact_context',{actor_input:user.id,kind_input:k,request_input:id})
    if(error) throw new Error(error.message)
    return {context:data}
  } catch(e) { return {error:e instanceof Error?e.message:'No se pudieron leer los contactos.'} }
}

const schema = z.object({
  id:z.string().uuid(),kind,contacts,
  amount:z.number().finite().min(0).max(10000),expected_amount:z.number().nullable(),
  reviewed:z.literal(true),note:z.string().trim().max(1500),
  week_revision:z.number().int().nonnegative().optional(),
  campus_id:z.string().uuid().optional(),deadline:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  selections:z.array(z.string().max(100)).min(1).max(3).optional(),
  version:z.string().length(64).optional(),total_cents:z.number().int().positive().optional(),plan:z.enum(['monthly','two']).optional(),
})
export async function acceptSectionRegistration(input:unknown) {
  let accepted=false
  try {
    const value=schema.parse(input)
    const {user,admin}=await requireWorkerAccess(value.kind==='campus'?'campus':'tournaments')
    const {data:approval,error}=value.kind==='campus'
      ? await admin.rpc('accept_campus_week_revision',{actor_input:user.id,request_input:value.id,review_input:value})
      : await admin.rpc('accept_section_with_contacts',{actor_input:user.id,kind_input:value.kind,request_input:value.id,review_input:value})
    if(error) throw new Error(error.message)
    if(approval?.already_accepted) return {success:true,message:'La plaza ya estaba aceptada. Se conservan los contactos y el envío anteriores.'}
    const childId=approval.child
    accepted=true
    let notice=''
    if(value.kind!=='event') {
      const {data:r,error:readError}=await admin.from('enrollment_requests').select('email,campus_details,tournament_details').eq('id',value.id).single()
      if(readError||!r) throw new Error('No se pudo revisar el acceso familiar.')
      const access=r.email.trim().toLowerCase()===value.contacts.email
        ?await onboardAcceptedFamily(childId,r.email)
        :{status:'needs_review',error:'La confirmación se ha solicitado al correo 1. Se conserva el acceso habitual del tutor.'}
      const column=value.kind==='campus'?'campus_details':'tournament_details'
      const {error:saveError}=value.kind==='campus'
        ?await admin.rpc('set_campus_onboarding',{request_input:value.id,access_input:access.status||'needs_review'})
        :await admin.from('enrollment_requests').update({[column]:{...(r[column]||{}),onboarding:{access:access.status||'needs_review'}}}).eq('id',value.id)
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
