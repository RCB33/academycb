'use client'
import { DraftInput, DraftSelect, DraftScope, useDraftState } from '@/components/forms/form-draft'
import Link from 'next/link'
import { EnrollmentPaymentChoice } from './enrollment-payment-choice'
import { participationTerms } from '@/lib/campus-registration'
import { campusAvailability, offerCampusPrice, offerTournamentQuote, type CampusOffer, type TournamentOffer } from '@/lib/offering'

const cls='mt-2 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-navy'
function Text({name,label,required=true,maxLength=120}:{name:string;label:string;required?:boolean;maxLength?:number}) {return <label className="block text-sm font-semibold">{label}<DraftInput name={name} required={required} maxLength={maxLength} className={cls}/></label>}
function YesNo({name,label}:{name:string;label:string}) {return <label className="block text-sm font-semibold">{label}<DraftSelect name={name} required defaultValue="" className={cls}><option value="">Selecciona</option><option>Sí</option><option>No</option></DraftSelect></label>}
export function CampusFields({prefix,campuses,initialId}:{prefix:string;campuses:CampusOffer[];initialId:string}) {
 const [id,setId]=useDraftState<string>(prefix+'edition', campuses.some(c=>c.id===initialId)?initialId:campuses[0]?.id||'', value => campuses.some(c => c.id === value))
 const campus=campuses.find(c=>c.id===id)
 return <section className="space-y-5 rounded-2xl border p-5"><h3 className="text-xl font-bold">Campus</h3><label className="block text-sm font-semibold">Edición<DraftSelect name={`${prefix}campus_id`} className={cls} required value={id} onChange={e=>setId(e.target.value)}><option value="">Elige campus</option>{campuses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</DraftSelect></label>{campus?<DraftScope name={prefix+id}><CampusEdition key={id} prefix={prefix} campus={campus}/></DraftScope>:<p>No hay una edición disponible.</p>}</section>
}
function CampusEdition({prefix:p,campus}:{prefix:string;campus:CampusOffer}) {
 const [savedWeeks,setWeeks]=useDraftState<string[]>(p+campus.id+'_weeks', [], values => values.every(value => campus.public_program.weeks.some(w => w.id === value))),[sibling,setSibling]=useDraftState<boolean>(p+campus.id+'_sibling', false)
 const program=campus.public_program
 const {weeks:available,pack}=campusAvailability(program)
 const expired=savedWeeks.some(value=>!available.some(w=>w.id===value))
 const weeks=expired?[]:savedWeeks
 return <><DraftInput type="hidden" name={p+'offer_version'} value={campus.updated_at}/><p className="text-sm">{campus.schedule} · {campus.location} · Nacidos entre {program.birth_from} y {program.birth_to}.</p>
 <fieldset className="space-y-3"><legend className="font-bold">Semanas</legend>
 {expired&&<p role="alert">Tu selección incluye semanas finalizadas. Vuelve a elegir las semanas disponibles.</p>}
 {available.map(w=><label key={w.id} className="flex gap-3 rounded-xl border p-3"><DraftInput name={p+'weeks'} type="checkbox"
  data-choice-error={w === available[0] && !weeks.length ? 'Selecciona al menos una semana de Campus.' : undefined} value={w.id} checked={weeks.includes(w.id)} onChange={e=>setWeeks(e.target.checked?[...weeks,w.id]:weeks.filter(v=>v!==w.id))}/><span>{w.label} · {w.price} €</span></label>)}
 {pack&&<button type="button" className="rounded-xl bg-gold p-3 font-bold" onClick={()=>setWeeks(program.weeks.map(w=>w.id))}>Pack completo · {program.pack_price} € · ahorra {(program.weeks.reduce((n,w)=>n+w.price,0)-program.pack_price).toFixed(2)} €</button>}<p aria-live="polite">Campus: {weeks.length?offerCampusPrice(weeks,program).toFixed(2):'—'} €</p></fieldset>
 <Text name={p+'team'} label="Equipo actual (o Sin equipo)"/><label className="block text-sm font-semibold">Modalidad<DraftSelect name={p+'role'} className={cls}><option>Jugador de campo</option><option>Portero</option></DraftSelect></label>
 <div className="grid gap-4 sm:grid-cols-2"><Text name={p+'allergies'} label="Alergias (o Ninguna)" maxLength={1000}/><Text name={p+'health_card'} label="Tarjeta sanitaria" maxLength={80}/></div><YesNo name={p+'medical_consent'} label="¿Autorizas asistencia médica si es necesaria?"/><label className="flex gap-3 text-sm"><DraftInput name={p+'health_consent'} type="checkbox" required/>Autorizo el tratamiento de datos de salud para atender al jugador durante el campus.</label>
 <label className="flex gap-3 text-sm"><DraftInput name={p+'sibling'} type="checkbox" checked={sibling} onChange={e=>setSibling(e.target.checked)}/>Segundo hermano inscrito: descuento del {program.sibling_discount} %, pendiente de comprobación y no descontado del resumen.</label>{sibling&&<Text name={p+'sibling_name'} label="Nombre del hermano ya inscrito"/>}
 <Text name={p+'preferences'} label="Preferencias (opcional)" required={false} maxLength={1000}/>{pack&&<Text name={p+'size'} label="Talla de sudadera (obligatoria con pack completo)" required={weeks.length===3} maxLength={40}/>}
 <p className="text-sm">Las imágenes del campus podrán utilizarse con fines informativos, promocionales y de difusión. Puedes rechazarlo sin impedir la inscripción.</p><YesNo name={p+'image_consent'} label="¿Autorizas este uso de imágenes?"/>
 <Text name={p+'reason'} label="¿Por qué habéis elegido el campus?"/><Text name={p+'expectations'} label="¿Qué esperáis de la experiencia?" maxLength={1000}/>
 <EnrollmentPaymentChoice prefix={p} service="campus"/><p className="text-sm">Recibirás el importe y las instrucciones de tu forma de pago por correo, después de aceptar la plaza.</p><label className="flex gap-3 text-sm"><DraftInput name={p+'payment_consent'} type="checkbox" required/>He leído y acepto las condiciones de pago.</label>
 <details className="rounded-xl border p-4"><summary className="cursor-pointer font-bold">Leer condiciones de participación del campus</summary>{participationTerms.map(([title,text])=><div key={title} className="mt-4 text-sm"><h4 className="font-bold">{title}</h4><p>{text}</p></div>)}</details><label className="flex gap-3 text-sm"><DraftInput name={p+'terms_consent'} type="checkbox" required/>He leído y acepto las condiciones de participación del campus.</label></>
}
export function TournamentFields({prefix:p,offer,initialId}:{prefix:string;offer:TournamentOffer;initialId:string}) {
 const [ids,setIds]=useDraftState<string[]>(p+'ids', offer.events.some(e=>e.id===initialId)?[initialId]:[], values => values.every(value => offer.events.some(e => e.id === value))),[owns,setOwns]=useDraftState<boolean>(p+'owns', false)
 const quote=ids.length?offerTournamentQuote(ids,owns,offer):null
 return <section className="space-y-5 rounded-2xl border p-5"><h3 className="text-xl font-bold">Torneos</h3><DraftInput type="hidden" name={p+'offer_version'} value={offer.version}/>
 {offer.events.map(e=><label key={e.id} className="flex gap-3 rounded-xl border p-4"><DraftInput name={p+'ids'} type="checkbox"
  data-choice-error={e === offer.events[0] && !ids.length ? 'Selecciona al menos un torneo.' : undefined} value={e.id} checked={ids.includes(e.id)} onChange={v=>setIds(v.target.checked?[...ids,e.id]:ids.filter(id=>id!==e.id))}/><span><strong>{e.name}</strong><span className="block text-sm">{e.date} · {e.categories.join(', ')}</span></span></label>)}
 <button type="button" className="rounded-xl bg-gold p-3 font-bold" onClick={()=>setIds(offer.events.map(e=>e.id))}>Los 3 torneos · {offer.prices[2]} € · ahorra {(offer.prices[0]*3-offer.prices[2]).toFixed(2)} €</button>
 <p className="text-sm">1 torneo: {offer.prices[0]} € · 2: {offer.prices[1]} € · 3: {offer.prices[2]} €. La equipación se añade si corresponde. El equipo revisará edad, categoría y compatibilidad de horarios.</p>{quote?.reviewCompatibility&&<p className="rounded-lg bg-amber-50 p-3 text-sm">231 Cup y Champions Dream coinciden en fechas. Academy comprobará la compatibilidad antes de aceptar ambas plazas.</p>}
 <Text name={p+'club'} label="Club actual (o Sin equipo)"/><Text name={p+'coach'} label="Entrenador actual (opcional)" required={false}/>
 <label className="block text-sm font-semibold">Categoría<DraftSelect name={p+'category'} required defaultValue="" className={cls}><option value="">Selecciona</option>{['S7','S8','S9','S10','S11','S12','Infantil F11'].map(c=><option key={c}>{c}</option>)}</DraftSelect></label>
 <label className="block text-sm font-semibold">Nivel<DraftSelect name={p+'level'} required defaultValue="" className={cls}><option value="">Selecciona</option>{[['primera','Primera'],['preferente','Preferente'],['segunda','Segunda'],['otra','Otro'],['sin_equipo','Sin equipo']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</DraftSelect></label>
 <label className="flex gap-3 text-sm"><DraftInput name={p+'owns_kit'} value="yes" type="checkbox" checked={owns} onChange={e=>setOwns(e.target.checked)}/>Ya tengo la equipación Academy.</label>
 {ids.some(id=>id!=='champions')&&!owns&&<div className="space-y-3"><p className="text-sm">Equipación: {offer.kit_price} €.</p>{[['shirt_size','Camiseta'],['shorts_size','Pantalón'],['socks_size','Medias']].map(([k,l])=><Text key={k} name={p+k} label={'Talla · '+l} maxLength={20}/>)}</div>}
 {ids.includes('champions')&&<label className="flex gap-3 text-sm"><DraftInput name={p+'champions_clothing'} type="checkbox"/>Quiero ropa prestada para Champions Dream; la devolveré al finalizar.</label>}
 <p className="rounded-xl bg-amber-50 p-4 text-sm"><Link href="/torneos#proximos-torneos" className="font-bold underline">Artena, Donosti y Pirineos · Solicitar plaza</Link><br/>Estos torneos tienen su propio formulario y modalidades de transferencia.</p><EnrollmentPaymentChoice prefix={p} service="tournament"/><p className="font-bold" aria-live="polite">Torneos y equipación: {quote?quote.total.toFixed(2):'—'} €</p>
 <label className="block text-sm font-semibold">Uso de imágenes con fines informativos y promocionales<DraftSelect name={p+'image_consent'} required defaultValue="" className={cls}><option value="">Selecciona</option><option value="yes">Sí autorizo</option><option value="no">No autorizo</option></DraftSelect></label>
 <label className="flex gap-3 text-sm"><DraftInput name={p+'participation_consent'} type="checkbox" required/><span>Autorizo la participación del jugador en los torneos seleccionados, sujeta a validación de Academy. He leído las <Link href="/terminos" target="_blank" className="underline">condiciones de participación</Link>.</span></label></section>
}
