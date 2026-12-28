'use client'
import { CampusRegistrationEditor } from './registration-editor'
import { SectionAcceptanceForm } from '@/components/section-acceptance-form'
import { Fragment, useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { WorkerCampusRequest } from '@/lib/campus-worker'
import { saveCampusRequestReview } from '@/app/actions/worker-campus'
const field='mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm'
const labels={pending:'Pendiente de validar',validated:'Revisión guardada',declined:'No validada'}
const weekLabels:Record<string,string>={'1':'22, 23 y 24 de diciembre','2':'28, 29, 30 y 31 de diciembre','3':'4, 5 y 7 de enero'}
export function CampusWorkerRequests({requests,showAll=false}:{requests:WorkerCampusRequest[];showAll?:boolean}) {
 const [search,setSearch]=useState(''),[status,setStatus]=useState(showAll?'all':'open')
 // A refresh replaces the edited card and can remove it from the open list.
 const [notice,setNotice]=useState<{id:string;text:string}>()
 const feedback=useCallback((element:HTMLParagraphElement|null)=>{
  if(!notice||!element)return
  element.focus({preventScroll:true})
  element.scrollIntoView({block:'center'})
 },[notice])
 const banner=notice&&<p ref={feedback} tabIndex={-1} role="status" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-slate-900 break-words">{notice.text}</p>
 const filtered=requests.filter(r=>(status==='all'||(status==='open'?!r.closed:!r.closed&&(r.review?.status||'pending')===status))&&`${r.child_name} ${r.guardian_name} ${r.email} ${r.activity_name}`.toLowerCase().includes(search.toLowerCase()))
 return <div className="space-y-4"><div className="grid gap-3 sm:grid-cols-3">{Object.entries(labels).map(([v,label])=><button type="button" key={v} onClick={()=>{setNotice(undefined);setStatus(v)}} aria-pressed={status===v} className="rounded-xl border bg-white p-4 text-left"><strong className="block text-2xl">{requests.filter(r=>!r.closed&&(r.review?.status||'pending')===v).length}</strong><span className="text-sm">{label}</span></button>)}</div><div className="grid gap-3 sm:grid-cols-2"><input aria-label="Buscar solicitud de Campus" placeholder="Jugador, familia o campus" value={search} onChange={e=>{setNotice(undefined);setSearch(e.target.value)}} className={field}/><select aria-label="Filtrar solicitudes de Campus" value={status} onChange={e=>{setNotice(undefined);setStatus(e.target.value)}} className={field}><option value="open">Solicitudes abiertas</option>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}<option value="all">Todas, incluidas las cerradas</option></select></div><p className="text-sm text-slate-600">{filtered.length} {filtered.length===1?'solicitud':'solicitudes'}</p>
 {notice&&!filtered.some(r=>r.id===notice.id)&&banner}
 {filtered.map(r=><Fragment key={r.id}>
  {notice?.id===r.id&&banner}
  <RequestCard key={`${r.id}-${r.review?.updated_at||''}-${r.closed}-${r.acceptance.weekRevision}`} request={r}
   onNotice={text=>setNotice({id:r.id,text})}/>
 </Fragment>)}
 {!filtered.length&&<p className="rounded-xl border bg-white p-6">No hay solicitudes con este filtro.</p>}</div>
}
function RequestCard({request:r,onNotice}:{request:WorkerCampusRequest;onNotice:(text:string)=>void}) {
 const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 return <article id={`solicitud-${r.id}`} className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="text-xl font-bold">{r.child_name}</h3><p className="text-slate-600">{r.activity_name}</p></div><span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-sm font-bold">{r.cancelled?'Inscripción cancelada':r.enrolled?'Inscripción tramitada':r.discarded?'Solicitud cerrada':labels[r.review?.status||'pending']}</span></div><p className="text-sm">Nacimiento: {new Date(r.birth_date+'T12:00:00').toLocaleDateString('es-ES')} · {r.club||'Club pendiente'} · {r.position||'Posición pendiente'}</p><p className="text-sm">Familia: {r.guardian_name} · {r.phone} · <span className="break-all">{r.email}</span></p><dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="font-bold">Semanas solicitadas</dt><dd>{r.weeks.map(w=>r.program?.weeks.find(week=>week.id===w)?.label||weekLabels[w]||w).join(' · ')||'No indicadas'}</dd></div><div><dt className="font-bold">Talla</dt><dd>{r.size||'No indicada'}</dd></div><div><dt className="font-bold">Alergias / información para la actividad</dt><dd className="whitespace-pre-wrap break-words">{r.allergies||'No indicada'}</dd></div><div><dt className="font-bold">Autorizaciones</dt><dd>Imágenes: {r.image_consent||'No consta'} · Asistencia médica: {r.medical_consent||'No consta'}</dd></div></dl>{r.preferences&&<p className="text-sm">Preferencias: {r.preferences}</p>}
 <CampusRegistrationEditor request={r} onSaved={name=>onNotice(`Inscripción guardada · ${name}`)}/>
 <details><summary className="cursor-pointer font-bold">{r.discarded?'Ver revisión':r.enrolled?'Editar grupo y notas':'Notas y grupo (borrador)'}</summary><form className="mt-4 space-y-3" onSubmit={async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);setBusy(true);setMessage('');try{const result=await saveCampusRequestReview({id:r.id,status:String(fd.get('status')||r.review?.status||'validated') as 'pending'|'validated'|'declined',group_name:String(fd.get('group_name')),note:String(fd.get('note')),documents_checked:fd.get('documents_checked')==='on'});if(result.error)setMessage(result.error);else{onNotice(`Revisión guardada · ${r.child_name}. Administración ya puede verla.`);router.refresh()}}catch{setMessage('No se pudo guardar. Inténtalo de nuevo.')}finally{setBusy(false)}}}><fieldset disabled={busy||r.discarded||r.cancelled} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">Validación de participación<select disabled={r.enrolled} name="status" defaultValue={r.review?.status||'pending'} className={field}>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="block text-sm font-bold">Grupo<input name="group_name" maxLength={100} defaultValue={r.review?.group_name||''} className={field}/></label></div><label className="flex gap-2 text-sm"><input type="checkbox" disabled={r.enrolled} name="documents_checked" defaultChecked={r.review?.documents_checked}/>Datos y autorizaciones revisados</label><label className="block text-sm font-bold">Notas para administración<textarea name="note" rows={3} maxLength={1500} defaultValue={r.review?.note||''} className={field}/></label>{!r.discarded&&!r.cancelled&&<button className="rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?'Guardando…':r.enrolled?'Guardar grupo y notas':'Guardar borrador'}</button>}</fieldset>{message&&<p role="status" className="text-sm">{message}</p>}</form></details>{!r.cancelled&&<SectionAcceptanceForm id={r.id} review={r.acceptance} onAccepted={text=>onNotice(`${r.child_name} · ${text}`)}/>}</article>
}
