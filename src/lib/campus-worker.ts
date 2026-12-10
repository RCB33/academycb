import 'server-only'
import { campusProgramSchema, type CampusProgram } from '@/lib/offering'
import type { SectionAcceptance } from '@/lib/section-acceptance'
import { requireWorkerAccess } from '@/lib/worker-access'
import { adminReadAll } from '@/lib/admin-read-all'

export type CampusReview = {status:'pending'|'validated'|'declined';group_name:string;note:string;documents_checked:boolean;updated_at:string}
export type WorkerCampusRequest = {
 id:string;child_name:string;birth_date:string;guardian_name:string;email:string;phone:string;activity_name:string;
 created_at:string;closed:boolean;enrolled:boolean;discarded:boolean;cancelled:boolean;weeks:string[];club:string;position:string;size:string;
 editablePlayer:boolean;editableTutor:boolean;paymentMethod:'cash'|'transfer';sibling:boolean;siblingName:string;reason:string;expectations:string;
 emergencyName:string;emergencyPhone:string;
 editions:{id:string;name:string;version:string;program:Pick<CampusProgram,'weeks'|'pack_price'>}[];
 program:Pick<CampusProgram,'weeks'|'pack_price'>|null;
 allergies:string;medical_consent:string;image_consent:string;preferences:string;review:CampusReview|null;acceptance:SectionAcceptance;
}
const text=(v:unknown)=>typeof v==='string'?v:''
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}

export async function getWorkerCampusRequests():Promise<WorkerCampusRequest[]> {
 const {admin}=await requireWorkerAccess('campus')
 const [requests,reviews,links,campuses]=await Promise.all([
  adminReadAll((from,to)=>admin.from('enrollment_requests').select('id,child_name,birth_date,guardian_name,email,phone,activity_name,created_at,status,campus_details,activity_id,linked_child_id,submitted_by').eq('service','campus').order('created_at',{ascending:false}).order('id').range(from,to)),
  adminReadAll((from,to)=>admin.from('campus_request_reviews').select('request_id,status,group_name,note,documents_checked,updated_at').order('request_id').range(from,to)),
  adminReadAll((from,to)=>admin.from('campus_request_links').select('request_id,entry:campus_enrollments(status,emergency_contact,emergency_phone)').order('request_id').range(from,to)),
  admin.from('campuses').select('id,name,updated_at,public_program').eq('status','published'),
 ])
 const editions=(campuses.data||[]).flatMap(c=>{
  const parsed=campusProgramSchema.safeParse(c.public_program)
  return parsed.success?[{id:c.id,name:c.name,version:c.updated_at,program:{weeks:parsed.data.weeks,pack_price:parsed.data.pack_price}}]:[]
 })
 return requests.data.map(r=>{
  const d=object(r.campus_details),review=reviews.data.find(v=>v.request_id===r.id)
  const link=links.data.find(v=>v.request_id===r.id)
  const entry=Array.isArray(link?.entry)?link.entry[0]:link?.entry
  const enrolled=r.status==='enrolled'||!!link
  const parsed = campusProgramSchema.safeParse(d.program_snapshot ?? campuses.data?.find(c=>c.id===r.activity_id)?.public_program)
  const program = parsed.success ? { weeks: parsed.data.weeks, pack_price: parsed.data.pack_price } : null
  const weekRevision = Array.isArray(d.week_changes) ? d.week_changes.length : 0
  // Only the section's reviewed price is exposed, not the finance ledger or health-card identifier.
  return {program,editions,cancelled:entry?.status==='cancelled',editablePlayer:!enrolled&&!r.linked_child_id,editableTutor:!enrolled&&!r.linked_child_id&&!r.submitted_by,
   emergencyName:text(entry?.emergency_contact),emergencyPhone:text(entry?.emergency_phone),
   paymentMethod:d.payment_choice==='cash'?'cash':'transfer',sibling:d.sibling===true,siblingName:text(d.sibling_name),reason:text(d.reason),expectations:text(d.expectations),acceptance:{weekRevision,kind:'campus',status:enrolled?'enrolled':r.status,amount:typeof d.quoted_amount==='number'?d.quoted_amount:null,campusId:r.activity_id||undefined,campuses:(campuses.data||[]).map(c=>({id:c.id,name:c.name})),breakdown:`Semanas: ${Array.isArray(d.weeks)?d.weeks.join(', '):'Revisar'} · ${d.sibling?'Revisar descuento por hermano · ':''}Pago: ${d.payment_choice==='cash'?'efectivo':'transferencia'}`},id:r.id,child_name:r.child_name,birth_date:r.birth_date,guardian_name:r.guardian_name,email:r.email,phone:r.phone,activity_name:r.activity_name,created_at:r.created_at,
   closed:enrolled||r.status==='lost',enrolled,discarded:r.status==='lost',
   weeks:Array.isArray(d.weeks)?d.weeks.filter((w):w is string=>typeof w==='string'):[],club:text(d.team),position:text(d.role),size:text(d.size),allergies:text(d.allergies),medical_consent:text(d.medical_consent),image_consent:text(d.image_consent),preferences:text(d.preferences),
   review:review?{status:review.status as CampusReview['status'],group_name:review.group_name,note:review.note,documents_checked:review.documents_checked,updated_at:review.updated_at}:null}
 })
}
