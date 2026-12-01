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
