'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { saveCampusRegistration } from '@/app/actions/worker-campus'
import type { WorkerCampusRequest } from '@/lib/campus-worker'
import { offerCampusPrice } from '@/lib/offering'

const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
const field = 'mt-1 block w-full rounded-lg border bg-white p-2 text-sm font-normal'

export function CampusRegistrationEditor({request:r,onSaved}:{request:WorkerCampusRequest;onSaved:(name:string)=>void}) {
  const router = useRouter()
  const originalEdition = r.acceptance.campusId || ''
  const [edition,setEdition] = useState(originalEdition)
  const [weeks,setWeeks] = useState(r.weeks)
  const [sibling,setSibling] = useState(r.sibling)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  if (r.discarded || r.cancelled) return null
  const offered = r.editions.find(c => c.id===edition)
  const moving = edition!==originalEdition
  const program = moving ? offered?.program : r.program
  const fullPack = !!program && weeks.length===program.weeks.length
  const defaults = {
    child_name:r.child_name,birth_date:r.birth_date,guardian_name:r.guardian_name,email:r.email,phone:r.phone,
    emergency_contact:r.emergencyName,emergency_phone:r.emergencyPhone,team:r.club,role:r.position,
    size:r.size,allergies:r.allergies,preferences:r.preferences,sibling_name:r.siblingName,
    reason:r.reason,expectations:r.expectations,payment_choice:r.paymentMethod,
  }
  function input(key:keyof typeof defaults,label:string,type='text',maxLength=150,required=false) {
    return <label className="block text-sm font-semibold">{label}
      <input className={field} name={key} type={type} maxLength={maxLength} required={required} defaultValue={defaults[key]||''}/>
    </label>
  }
  function notes(key:'allergies'|'expectations'|'preferences',label:string) {
    return <label className="block text-sm font-semibold">{label}
      <textarea className={field} name={key} rows={2} maxLength={1000} defaultValue={defaults[key]}/>
    </label>
  }
  return <details className="rounded-xl border p-4">
    <summary className="cursor-pointer font-bold text-navy">Editar inscripción de Campus</summary>
    <form className="mt-4 space-y-3" onSubmit={async event=>{
      event.preventDefault()
      if (busy) return
      const data = new FormData(event.currentTarget)
      const changes:Record<string,unknown> = {}
      for (const [key,previous] of Object.entries(defaults)) {
        const value = data.get(key)
        if (typeof value==='string' && value.trim()!==(previous||'')) changes[key]=value.trim()
      }
      if (sibling!==r.sibling) changes.sibling=sibling
      if (!sibling && r.siblingName && r.sibling) changes.sibling_name=''
      if (moving) { changes.campus_id=edition; changes.offer_version=offered?.version }
      if (moving || [...weeks].sort().join()!==[...r.weeks].sort().join()) changes.weeks=weeks
      if (changes.weeks && !weeks.length) { setMessage('Selecciona al menos una semana.'); return }
      if (!Object.keys(changes).length) { setMessage('Los datos ya están guardados.'); return }
      setBusy(true);setMessage('')
      try {
        const result=await saveCampusRegistration({id:r.id,enrolled:r.enrolled,revision:r.acceptance.weekRevision,changes})
        if (result.error) setMessage(result.error)
        else { onSaved(String(changes.child_name||r.child_name)); router.refresh() }
      } catch { setMessage('No se pudo confirmar el cambio. Recarga la solicitud.') }
      finally { setBusy(false) }
    }}>
      <fieldset disabled={busy} className="space-y-4">
        <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 font-bold">Jugador y familia</legend>
          {r.editablePlayer && <>{input('child_name','Nombre del jugador','text',120,true)}{input('birth_date','Fecha de nacimiento','date',10,true)}</>}
          {r.editableTutor && <>{input('guardian_name','Nombre del tutor','text',120,true)}{input('email','Correo de la solicitud','email',200,true)}{input('phone','Teléfono del tutor','tel',20,true)}</>}
          {!r.editableTutor && !r.enrolled && <p className="text-sm sm:col-span-2">Elige el correo y el teléfono de esta actividad en «Revisar importe y aceptar plaza».</p>}
          {r.enrolled && <>{input('emergency_contact','Contacto de emergencia')}{input('emergency_phone','Teléfono de emergencia','tel',20)}</>}
          {input('team','Club o equipo')}
          <label className="text-sm font-semibold">Modalidad<select className={field} name="role" defaultValue={r.position}><option value="" disabled>Elige la modalidad</option><option>Jugador de campo</option><option>Portero</option></select></label>
        </fieldset>
        <fieldset className="space-y-2"><legend className="font-bold">Cambiar semanas o pack</legend>
          {!r.enrolled && <label className="block text-sm font-semibold">Edición del Campus<select className={field} value={edition} onChange={e=>{
            setEdition(e.target.value); setWeeks(e.target.value===originalEdition?r.weeks:[])
          }}>
            {!r.editions.some(c=>c.id===originalEdition) && <option value={originalEdition}>{r.activity_name || 'Elige una edición'}</option>}
            {r.editions.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>}
          {program && <>{program.weeks.map(w=><label key={w.id} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={weeks.includes(w.id)} onChange={e=>setWeeks(e.target.checked?[...weeks,w.id]:weeks.filter(id=>id!==w.id))}/>
            Semana {w.id} · {w.label} · {euro.format(w.price)}
          </label>)}
          <button type="button" className="rounded-lg border px-3 py-2 font-semibold" onClick={()=>setWeeks(program.weeks.map(w=>w.id))}>Elegir pack completo · {euro.format(program.pack_price)}</button>
          {weeks.length>0 && weeks.every(id=>program.weeks.some(w=>w.id===id)) && new Set(weeks).size===weeks.length && <p aria-live="polite" className="font-semibold">Tarifa base de la selección · {euro.format(offerCampusPrice(weeks,program))}</p>}</>}
          {input('size','Talla de sudadera','text',40,fullPack)}
        </fieldset>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={sibling} onChange={e=>setSibling(e.target.checked)}/>Segundo hermano inscrito</label>
        {sibling && input('sibling_name','Nombre del hermano','text',120,true)}
        {notes('allergies','Alergias e información para la actividad')}
        {notes('preferences','Preferencias')}
        {input('reason','Motivo de participación')}
        {notes('expectations','Expectativas')}
        <label className="block text-sm font-semibold">Forma de pago acordada<select className={field} name="payment_choice" defaultValue={r.paymentMethod}><option value="transfer">Transferencia</option><option value="cash">Efectivo</option></select></label>
        <p className="text-sm text-slate-600">{r.enrolled?'La plaza ya está aceptada. Si el cambio requiere ajustar el importe, revisa el recibo con administración.':'Al aceptar la plaza podrás revisar el importe final y enviar la confirmación a la familia.'}</p>
        <button className="rounded-lg bg-navy px-4 py-3 font-bold text-white disabled:opacity-50">{busy?'Guardando…':'Guardar cambios'}</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>
}
