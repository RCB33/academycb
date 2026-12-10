'use server'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireWorkerAccess } from '@/lib/worker-access'
const ReviewSchema=z.object({id:z.string().uuid(),status:z.enum(['pending','validated','declined']),group_name:z.string().trim().max(100),note:z.string().trim().max(1500),documents_checked:z.boolean()})
export async function saveCampusRequestReview(input:z.infer<typeof ReviewSchema>) {
 try {
  const {admin,user}=await requireWorkerAccess('campus')
  const parsed=ReviewSchema.safeParse(input)
  if(!parsed.success)return {error:'Revisa los datos de validación.'}
  const v=parsed.data
  const {error}=await admin.rpc('review_worker_campus_request',{actor_input:user.id,request_input:v.id,status_input:v.status,group_input:v.group_name,note_input:v.note,documents_input:v.documents_checked})
  if(error) {
   const known=['No tienes permiso para validar solicitudes de Campus.','Revisa los datos de validación.','Solicitud de Campus no disponible.','Esta solicitud ya está cerrada. Revisa su estado con administración.']
   return {error:known.includes(error.message)?error.message:'No se pudo guardar la revisión. Recarga e inténtalo de nuevo.'}
  }
  for(const path of ['/equipo/campus','/admin/campus/solicitudes'])revalidatePath(path)
  return {success:true}
 }catch{return {error:'Tu acceso a Campus no está activo o no se pudo guardar. Recarga y comprueba tus permisos.'}}
}

const phoneReviewSchema = z.object({
  id: z.string().uuid(),
  expectedPhone: z.string().max(100).nullable(),
  confirmedPhone: z.string().trim().regex(/^\+?[0-9 ()-]{9,20}$/),
  verified: z.literal(true),
})

export async function correctCampusRequestPhone(input: unknown) {
  const parsed = phoneReviewSchema.safeParse(input)
  if (!parsed.success) return { error: 'Introduce el teléfono y confirma que lo has comprobado con la familia.' }
  try {
    const { user, admin } = await requireWorkerAccess('campus')
    const { id, expectedPhone, confirmedPhone } = parsed.data
    const { data, error } = await admin.rpc('correct_campus_request_phone', {
      actor_input: user.id, request_input: id, expected_phone_input: expectedPhone, confirmed_phone_input: confirmedPhone,
    })
    if (error) return { error: 'No se pudo guardar la revisión del teléfono. Inténtalo de nuevo.' }
    switch (data) {
      case 'matched':
        revalidatePath('/equipo/campus')
        revalidatePath('/admin/campus/solicitudes')
        return { success: true }
      case 'stale': return { error: 'Otra persona ha cambiado la solicitud. Recarga antes de continuar.' }
      case 'closed': return { error: 'La solicitud ya no está abierta para revisión.' }
      case 'review_identity': return { error: 'Pide a administración que revise el nombre y el correo del tutor antes de aceptar.' }
      case 'review_guardian_phone': return { error: 'El número confirmado difiere de la ficha del tutor. Pide a administración que compruebe el cambio con la familia y actualice la ficha en Jugadores → Editar tutor. Después vuelve a revisar esta solicitud.' }
      case 'invalid': return { error: 'Revisa el formato del teléfono.' }
      default: return { error: 'No se pudo autorizar la revisión de esta solicitud de Campus.' }
    }
  } catch {
    return { error: 'No se pudo completar la revisión. Comprueba tu acceso a Campus.' }
  }
}

const weekEdit = z.object({
  id: z.string().uuid(), revision: z.number().int().nonnegative(),
  weeks: z.array(z.enum(['1', '2', '3'])).min(1).max(3),
  size: z.string().trim().max(40),
})

export async function changeCampusWeeks(input: unknown) {
  const parsed = weekEdit.safeParse(input)
  if (!parsed.success) return { error: 'Revisa las semanas seleccionadas y la talla.' }
  try {
    const { user, admin } = await requireWorkerAccess('campus')
    const { id, revision, weeks, size } = parsed.data
    const { data, error } = await admin.rpc('edit_pending_campus_weeks', {
      actor_input: user.id, request_input: id, weeks_input: weeks, size_input: size, revision_input: revision,
    })
    if (error) return { error: 'No se pudo guardar. Recarga para comprobar las semanas.' }
    if (data === 'saved') {
      revalidatePath('/equipo/campus')
      revalidatePath('/admin/campus/solicitudes')
      return { success: true }
    }
    const messages: Record<string, string> = {
      closed: 'La solicitud ya está cerrada.', stale: 'Otra persona ha cambiado las semanas. Recarga la solicitud.',
      size: 'Indica la talla de sudadera del pack completo.', invalid: 'Elige semanas disponibles de esta edición.',
      no_program: 'Esta solicitud necesita una edición con tarifas configuradas.',
    }
    return { error: messages[String(data)] || 'No tienes permiso para modificar esta solicitud.' }
  } catch {
    return { error: 'Comprueba tu acceso a la sección de Campus.' }
  }
}

const shortText = z.string().trim().max(150)
const phone = z.string().trim().regex(/^\+?[0-9 ()-]{9,20}$/)
const detailChanges = z.object({
  child_name: shortText.min(2).max(120), birth_date: z.iso.date(),
  guardian_name: shortText.min(2).max(120), email: z.email().max(200).toLowerCase(), phone,
  emergency_contact: shortText.min(2), emergency_phone: phone,
  team: shortText, role: z.enum(['Jugador de campo','Portero']), size: shortText.max(40),
  allergies: z.string().trim().max(1000), preferences: z.string().trim().max(1000),
  reason: shortText, expectations: z.string().trim().max(1000), sibling: z.boolean(), sibling_name: shortText.max(120),
  payment_choice: z.enum(['transfer','cash']), weeks: weekEdit.shape.weeks,
  campus_id: z.uuid(), offer_version: z.string().max(48),
}).partial().strict()
const editRegistration = z.object({ id:z.uuid(), revision:z.number().int().nonnegative(), enrolled:z.boolean(), changes:detailChanges })
export async function saveCampusRegistration(input: unknown) {
  const parsed = editRegistration.safeParse(input)
  if (!parsed.success) return { error: 'Comprueba los campos modificados, especialmente el correo, la fecha y el teléfono.' }
  try {
    const { user, admin } = await requireWorkerAccess('campus')
    const { id, revision, enrolled, changes } = parsed.data
    const { data, error } = await admin.rpc('edit_campus_registration', {
      actor_input:user.id, request_input:id, revision_input:revision, enrolled_input:enrolled, changes,
    })
    if (error) return { error:'No se pudo guardar la inscripción. Recarga para comprobar su estado.' }
    if (data !== 'saved') {
      const messages: Record<string,string> = {
        closed:'Esta inscripción está cerrada o cancelada.',
        stale:'La inscripción o la oferta ha cambiado. Recarga antes de guardar.',
        identity:'Comprueba el jugador y la familia vinculados. Puedes revisar el contacto para la actividad al aceptar.',
        edition:'Elige una edición disponible y sus semanas.', birth:'La fecha de nacimiento debe corresponder a las edades de esta edición.',
        duplicate:'Este jugador ya tiene una solicitud en la edición elegida.',
        size:'Indica la talla de la sudadera para el pack completo.', invalid:'Revisa los datos modificados.',
      }
      return {error:messages[String(data)] || 'Tu cuenta necesita permiso de gestión de Campus.'}
    }
    for (const path of ['/equipo/campus','/admin/campus/solicitudes','/portal/actividades']) revalidatePath(path)
    return {success:true}
  } catch {
    return {error:'No se pudo guardar. Comprueba tu acceso a Campus.'}
  }
}
