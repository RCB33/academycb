'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SectionAcceptance } from '@/lib/section-acceptance'
import { SectionContactFields } from '@/components/section-contact-fields'
import type { ContactContext } from '@/lib/section-contact-types'
import { acceptSectionRegistration, getSectionContacts } from '@/app/actions/section-acceptance'

const field='mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm'
export function SectionAcceptanceForm({id,review,tournaments=[],onAccepted}:{onAccepted?:(message:string)=>void;id:string;review:SectionAcceptance;tournaments?:{id:string;name:string}[]}) {
 const router=useRouter()
 const [amount,setAmount]=useState(review.amount===null?'':String(review.amount)),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[done,setDone]=useState(false)
 const [context,setContext]=useState<ContactContext>()
 const [contactError,setContactError]=useState('')
 const [loading,setLoading]=useState(false)
 async function loadContacts(){
  setLoading(true);setContactError('')
  try {const result=await getSectionContacts(review.kind,id);setContext(result.context);setContactError(result.error||'')}
  catch{setContactError('No se pudieron cargar los contactos.')}
  finally{setLoading(false)}
 }
 const toggle=(e:React.SyntheticEvent<HTMLDetailsElement>)=>{if(e.currentTarget.open&&!context&&!loading)void loadContacts()}
 const feedback=contactError?<p role="alert">{contactError} <button type="button" className="font-bold underline" onClick={loadContacts}>Volver a consultar</button></p>:<p role="status">Cargando contactos…</p>
 const accepted=done||(review.kind==='event'?['awaiting_payment','proof_review','confirmed'].includes(review.status):review.status==='enrolled')
 if(accepted)return <div role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"><strong>Plaza aceptada</strong><p>No necesita otra aprobación de Karen. El estado del pago se comprueba por separado.</p>{message&&<p>{message}</p>}<details onToggle={toggle}><summary className="cursor-pointer font-bold">Ver contactos de la actividad</summary>{context?<SectionContactFields context={context} readOnly/>:feedback}</details></div>
 if(['lost','cancelled'].includes(review.status))return <p className="mt-4 text-sm">Solicitud cerrada.</p>
 return <details onToggle={toggle} className="mt-4 rounded-xl border border-yellow-300 bg-yellow-50 p-4"><summary className="cursor-pointer font-bold">Revisar importe y aceptar plaza</summary><form className="mt-4 space-y-3" onSubmit={async e=>{
  e.preventDefault();if(!context?.revision||busy)return;const fd=new FormData(e.currentTarget)
  if(!confirm(`¿Aceptar la plaza por ${Number(amount).toFixed(2)} € y enviar la confirmación a ${String(fd.get('email')).trim()}? El pago seguirá pendiente.`))return
  setBusy(true);setMessage('')
  try{const result=await acceptSectionRegistration({id,kind:review.kind,amount:Number(amount),expected_amount:review.amount,reviewed:fd.get('reviewed')==='on',
    contacts:{name:fd.get('name'),email:fd.get('email'),email2:fd.get('email2'),phone:fd.get('phone'),phone2:fd.get('phone2'),confirmed:fd.get('contactConfirmed')==='on',otherFamily:fd.get('otherFamily')==='on',revision:fd.get('contactRevision')},note:String(fd.get('note')||''),
    ...(review.kind==='event'?{deadline:String(fd.get('deadline')),selections:fd.getAll('selection').map(String)}:{}),
    ...(review.kind==='campus'?{campus_id:String(fd.get('campus_id')),week_revision:review.weekRevision}:{}),
    ...(review.kind==='travel'?{version:review.version,plan:review.plan,total_cents:Math.round((review.amount||0)*100)}:{})})
   const feedback=result.error||result.message||'Plaza aceptada.'
   if(result.success){
    setDone(true);setContext(undefined)
    if(onAccepted)onAccepted(feedback)
    else setMessage(feedback)
    router.refresh()
   }else setMessage(feedback)
  }catch{setMessage('No se pudo completar. Recarga para comprobar el estado antes de reintentar.')}finally{setBusy(false)}
 }}><fieldset disabled={busy} className="space-y-3"><p className="text-sm">{review.breakdown}</p>{context?<SectionContactFields context={context}/>:feedback}
 {review.kind==='event'&&<><fieldset className="space-y-2"><legend className="font-semibold">Torneos que aceptas</legend>{tournaments.map(t=><label key={t.id} className="flex gap-2 text-sm"><input type="checkbox" name="selection" value={t.id} defaultChecked/>{t.name}</label>)}</fieldset><p className="text-xs">Si cambias la selección, revisa también el importe final y explica el ajuste.</p><label className="block text-sm font-bold">Fecha límite de transferencia<input type="date" name="deadline" required className={field}/></label></>}
 {review.kind==='campus'&&<label className="block text-sm font-bold">Edición del campus<select name="campus_id" defaultValue={review.campusId||''} required className={field}><option value="">Selecciona la edición</option>{review.campuses?.filter(c=>!review.campusId||c.id===review.campusId).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
 <label className="block text-sm font-bold">Importe final (€)<input type="number" min="0" max="10000" step="0.01" required readOnly={review.kind==='travel'} value={amount} onChange={e=>setAmount(e.target.value)} className={field}/></label>
 <label className="block text-sm font-bold">Motivo del ajuste / notas de aceptación<textarea name="note" required={review.kind!=='travel'&&Number(amount)!==review.amount} minLength={5} maxLength={1500} placeholder="Por ejemplo: solo pantalón y medias, 30 €" className={field}/></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" required name="reviewed"/>He revisado los datos, autorizaciones, grupo/equipo, disponibilidad e importe.</label><p className="text-xs text-slate-700">Esta es la aceptación definitiva de la plaza. La familia recibe las instrucciones para pagar; no se registra ningún ingreso como cobrado.</p>
 <button disabled={!context?.revision||busy} className="w-full rounded-xl bg-yellow-400 px-4 py-3 font-bold text-slate-900 disabled:opacity-50">{busy?'Aceptando…':'Aceptar plaza y enviar confirmación'}</button></fieldset>{message&&<p role="status" className="text-sm">{message}</p>}</form></details>
}
