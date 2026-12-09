'use client'

import { useState } from 'react'
import type { ActivityContacts, ContactContext, TutorContact } from '@/lib/section-contact-types'

const inputClass='mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm'
function ContactCard({title,value}:{title:string;value:TutorContact}) {
  return <div className="min-w-0 rounded-lg border bg-white p-3"><strong>{title}</strong>
    <p>{value.name||'Sin nombre'}</p><p className="break-all">{value.email||'Sin correo'}</p><p>{value.phone||'Sin teléfono'}</p></div>
}
export function SectionContactFields({context,readOnly=false}:{context:ContactContext;readOnly?:boolean}) {
  const {submitted,official,saved}=context
  const initial=official||submitted
  const [values,setValues]=useState<ActivityContacts>(saved||{name:initial.name||'',email:initial.email||'',phone:initial.phone||'',email2:'',phone2:'',otherFamily:false})
  const [confirmed,setConfirmed]=useState(false)
  const change=(patch:Partial<ActivityContacts>)=>{setValues(v=>({...v,...patch}));setConfirmed(false)}
  const useContact=(c:TutorContact)=>change({name:c.name||'',email:c.email||'',phone:c.phone||''})
  return <section className="space-y-3 rounded-xl border bg-white p-3 text-sm"><h3 className="font-bold">Contactos de esta actividad</h3>
    <div className="grid gap-2 sm:grid-cols-2"><ContactCard title="Solicitud original" value={submitted}/>{official&&<ContactCard title="Ficha del tutor" value={official}/>}</div>
    {!!context.differences?.length&&<p className="rounded-lg bg-amber-100 p-3" role="status"><strong>Datos distintos en la ficha y la solicitud</strong> · {context.differences.join(', ')}. Comprueba con la familia cuáles debes utilizar.</p>}
    {readOnly ? saved&&<><ContactCard title="Contacto elegido para la actividad" value={saved}/>{(saved.email2||saved.phone2)&&<p className="break-words">Contacto alternativo · {[saved.email2,saved.phone2].filter(Boolean).join(' · ')}</p>}</> :
    <><p>El correo 1 recibe la confirmación de plaza. Puedes conservar un segundo correo y teléfono para contactar con la familia.</p>
    {official&&<div className="flex flex-wrap gap-2"><button type="button" className="rounded-lg border p-2" onClick={()=>useContact(official)}>Usar los de la ficha</button><button type="button" className="rounded-lg border p-2" onClick={()=>useContact(submitted)}>Usar los de la solicitud</button></div>}
    <div className="grid gap-3 sm:grid-cols-2">{([['name','Nombre completo del tutor','text'],['email','Correo 1 · confirmación','email'],['email2','Correo 2 · opcional','email'],['phone','Teléfono 1','tel'],['phone2','Teléfono 2 · opcional','tel']] as const).map(([key,label,type])=><label key={key} className="font-semibold">{label}<input className={inputClass} name={key} type={type} required={!key.endsWith('2')} maxLength={type==='email'?254:type==='tel'?25:150} value={values[key]} onChange={e=>change({[key]:e.target.value})}/></label>)}</div>
    {official&&!context.bound&&<label className="flex gap-2"><input type="checkbox" name="otherFamily" checked={values.otherFamily} onChange={e=>change({otherFamily:e.target.checked})}/>La ficha mostrada pertenece a otra familia. Usar los datos corregidos sin vincular al jugador a esa ficha.</label>}
    <input type="hidden" name="contactRevision" value={context.revision}/>
    <label className="flex items-start gap-2"><input type="checkbox" name="contactConfirmed" checked={confirmed} required onChange={e=>setConfirmed(e.target.checked)}/>{official&&!values.otherFamily?'He comprobado que es la misma familia y que los contactos elegidos son correctos.':'He comprobado a qué familia corresponde el jugador y sus contactos.'}</label></>}
  </section>
}
