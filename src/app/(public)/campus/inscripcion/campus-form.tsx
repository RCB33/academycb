'use client'
import { enrollmentPaymentLabel } from '@/lib/enrollment-payment'
import { EnrollmentPaymentChoice } from '../../inscripcion/enrollment-payment-choice'
import { BirthDateInput } from '@/components/ui/birth-date-input'
import { FormDraft, DraftNotice, DraftInput, DraftSelect, DraftScope, useDraftState, useFormDraft } from '@/components/forms/form-draft'
import { useT } from '@/lib/i18n/client'

import { useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import type {FamilyContext} from '@/lib/family-context'
import { participationTerms } from '@/lib/campus-registration'
import { campusAvailability, offerCampusPrice, type CampusOffer } from '@/lib/offering'
const inputClass = 'mt-2 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-navy'
function Field({ name, label, type = 'text', required = true, ...props }: { name: string; label: string; type?: string; required?: boolean; min?: string; max?: string; maxLength?: number; defaultValue?:string; readOnly?:boolean }) {
    const translate = useT()
 return <label className="block text-sm font-semibold">{translate(label)}{translate(required ? ' *' : '')}<DraftInput name={name} type={type} required={required} maxLength={150} className={inputClass} {...props} /></label> }
function Section({ title, children }: { title: string; children: ReactNode }) {
    const translate = useT()
 return <fieldset className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-8"><legend className="rounded-lg bg-navy px-4 py-2 font-heading text-xl font-bold text-white">{translate(title)}</legend>{translate(children)}</fieldset> }
function Choice({ name, label }: { name: string; label: string }) {
    const translate = useT()
 return <label className="block text-sm font-semibold">{translate(label)} {translate(" *")}<DraftSelect name={name} required defaultValue="" className={inputClass}><option value="" disabled>{translate("Selecciona una opción")}</option><option value="Sí">{translate("Sí")}</option><option value="No">{translate("No")}</option></DraftSelect></label> }
function Accept({ name, children }: { name: string; children: ReactNode }) {
    const translate = useT()
 return <label className="flex items-start gap-3 text-sm leading-relaxed"><DraftInput name={name} type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-amber-600" /><span>{translate(children)} {translate(" *")}</span></label> }
export default function CampusForm(props: ComponentProps<typeof CampusFields>) {
 return <FormDraft shared={`campus:${props.campus.id}:${props.initialChild || 'default'}`} owner={props.family?.email} storageKey={`academy:draft:campus:${props.campus.id}:${props.family?.userId || "guest"}:${props.initialChild || "default"}`}><CampusFields {...props} /></FormDraft>
}
function CampusFields({campus,family=null,initialChild=''}:{campus:CampusOffer;family?:FamilyContext|null;initialChild?:string}) {
    const program=campus.public_program
    const {weeks:campusWeeks,pack}=campusAvailability(program)
    const [childId,setChildId]=useDraftState('child', initialChild&&family?.children.some(c=>c.id===initialChild)?initialChild:family?.children.length===1?family.children[0].id:'')
    const selectedChild=family?.children.find(c=>c.id===childId)
    const step = (title: string) => pack ? title : title.replace(/^\d+/, n => String(Number(n) - 1))
    const savings=campusWeeks.reduce((n,w)=>n+w.price,0)-program.pack_price
    const translate = useT()

    const [savedWeeks, setWeeks] = useDraftState<string[]>('weeks', [], ids => new Set(ids).size === ids.length && ids.every(id => program.weeks.some(week => week.id === id)))
    const expired = savedWeeks.some(id => !campusWeeks.some(w => w.id === id))
    const weeks = expired ? [] : savedWeeks
    const [sibling, setSibling] = useDraftState<boolean>('sibling', false)
    const draft = useFormDraft()
    const sending = useRef(false)
    const [requestId, setRequestId] = useDraftState<string>('requestId', '')
    const [pending, setPending] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)
    const [submittedPayment,setSubmittedPayment] = useState('')
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        if (sending.current) return
        setError('')
        if (!weeks.length) { setError('Selecciona al menos una semana.'); return }
        sending.current = true
        setPending(true)
        try {
            const fd = new FormData(e.currentTarget)
            const data = Object.fromEntries(fd)
            const id = requestId || crypto.randomUUID()
            if (!requestId) setRequestId(id)
            if (!await draft.ready()) return

            const res = await fetch('/api/campus-enrollment', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, request_id:id, linked_child_id:childId, campus_id:campus.id,offer_version:campus.updated_at, weeks, sibling, sibling_name: data.sibling_name || '', size: data.size || '', payment_consent: fd.has('payment_consent'), privacy_consent: fd.has('privacy_consent'), health_consent: fd.has('health_consent'), terms_consent: fd.has('terms_consent') }) })
            const result = await res.json()
            if (!res.ok || !result.success) throw new Error(result.error || 'No se ha podido enviar.')
            draft.clear()
            setSubmittedPayment(String(data.payment_choice)); setSuccess(true)
        } catch (err) { setError(err instanceof Error ? err.message : 'Error de conexión. Inténtalo de nuevo.') } finally { sending.current = false; setPending(false) }
    }
    if (success) return <div className="my-10 rounded-2xl border border-green-300 bg-green-50 p-8" role="status"><h2 className="text-3xl font-bold">{translate("Inscripción recibida")}</h2><p className="mt-4">{translate("Secretaría revisará tu solicitud y confirmará plaza e importe. El envío del formulario no acredita el pago.")}</p><p className="mt-3">{translate("Forma de pago · Campus:")} <strong>{translate(enrollmentPaymentLabel(submittedPayment))}</strong>. {translate("Para cualquier consulta, contacta al ")}<a className="underline" href="https://wa.me/34691179600">{translate("691 17 96 00 por WhatsApp")}</a>{translate(".")}</p><Link href={family?'/portal/actividades':'/campus'} className="mt-6 inline-block font-bold underline">{family?'Ver mis actividades':translate('Volver a Campus')}</Link></div>
    return <DraftScope name={childId}><form key={childId} onSubmit={submit} className="mt-10 space-y-8">
        <DraftNotice /><Link href={`/inscripcion?service=campus&activity=${campus.id}`} className="block rounded-xl border border-gold bg-amber-50 p-4 font-bold text-navy">¿También Academia o Torneos? Solicita las tres opciones en un solo formulario →</Link>
        <p className="text-sm text-slate-600">{translate("Los campos con * son obligatorios.")}</p>
        <div className="hidden" aria-hidden="true"><DraftInput name="website" tabIndex={-1} autoComplete="off" /></div>
        {!!family?.children.length&&<label className="block rounded-2xl border border-gold/30 bg-amber-50/50 p-5 text-sm font-bold">¿A quién quieres apuntar?<DraftSelect aria-label="Jugador de tu familia" value={childId} onChange={e=>{setChildId(e.target.value);setError('')}} className={inputClass}><option value="">Añadir otro hijo</option>{family.children.map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}</DraftSelect><span className="mt-2 block text-xs font-normal text-slate-500">Usamos su ficha actual. Solo tendrás que completar los datos de este campus y revisar las autorizaciones.</span></label>}
        <Section key={childId} title={translate("1 · Datos del jugador")}><Field name="child_name" label={translate("Nombre y apellidos")} defaultValue={selectedChild?.full_name||''} readOnly={!!selectedChild}/><BirthDateInput name="birth_date" defaultValue={selectedChild?.birth_date||''} readOnly={!!selectedChild?.birth_date} min={`${program.birth_from}-01-01`} max={`${program.birth_to}-12-31`} /><Field name="team" label={translate("Equipo actual (indica «Sin equipo» si corresponde)")} /><label className="block text-sm font-semibold">{translate("Modalidad dentro del campus *")}<DraftSelect name="role" className={inputClass}><option value="Jugador de campo">{translate("Jugador de campo")}</option><option value="Portero">{translate("Portero")}</option></DraftSelect></label></Section>
        <Section title={translate("2 · Tutor legal")}><Field defaultValue={family?.guardianName||''} name="guardian_name" label={translate("Nombre y apellidos del tutor legal")} /><Field defaultValue={family?.phone||''} name="phone" label={translate("Teléfono de contacto")} type="tel" /><Field defaultValue={family?.email||''} readOnly={!!family} name="email" label={translate("Correo electrónico")} type="email" /></Section>
        <Section title={translate("3 · Salud")}><Field name="allergies" label={translate("Alergias conocidas (indica «Ninguna» si corresponde)")} maxLength={1000} /><Field name="health_card" label={translate("Número de tarjeta sanitaria")} maxLength={80} /><Choice name="medical_consent" label={translate("¿Autorizas asistencia médica si es necesaria?")} /><Accept name="health_consent">{translate("Autorizo el tratamiento de estos datos de salud para atender al jugador durante el campus.")}</Accept></Section>
        <Section title={translate(pack ? "4 · Semanas y pack" : "4 · Semanas disponibles")}>
        {expired && <p role="alert">{translate("Tu selección incluye semanas finalizadas. Vuelve a elegir las semanas disponibles.")}</p>}
        {pack && <p className="text-sm text-slate-600">Selecciona las semanas. Pack completo: {program.pack_price} €, con sudadera incluida. Ahorro: {savings} €.</p>}
        {translate(campusWeeks.map(w => <label key={w.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4"><DraftInput type="checkbox" checked={weeks.includes(w.id)} onChange={e => setWeeks(e.target.checked ? [...weeks,w.id] : weeks.filter(v => v !== w.id))} className="h-5 w-5 accent-amber-600" /><span className="flex-1">{translate("Semana ")}{translate(w.id)}{translate(": ")}{translate(w.label)}</span><strong>{translate(w.price)} {translate(" €")}</strong></label>))}
        {pack && <button type="button" onClick={() => setWeeks(['1','2','3'])} className="rounded-xl bg-gold px-5 py-3 font-bold">Elegir pack completo · {program.pack_price} €</button>}
        <p className="text-2xl font-bold" aria-live="polite">{translate("Tarifa: ")}{translate(weeks.length?offerCampusPrice(weeks,program):0)} {translate(" €")}</p><label className="flex gap-3 text-sm"><DraftInput type="checkbox" checked={sibling} onChange={e => setSibling(e.target.checked)} />Es el segundo hermano inscrito ({program.sibling_discount} % de descuento, sujeto a comprobación).</label>{translate(sibling && <Field name="sibling_name" label={translate("Nombre del hermano ya inscrito")} />)}<Field name="preferences" label={translate("Combinación de semanas o preferencias")} required={false} maxLength={1000} /></Section>
        {pack && <Section title={translate("5 · Equipación")}><p className="text-sm">{translate("Sudadera incluida únicamente con el pack completo.")}</p><Field name="size" label={translate("Talla de sudadera infantil o adulto (ej. infantil 12, adulto M)")} required={weeks.length === 3} maxLength={40} /></Section>}
        <Section title={step(translate("6 · Pago"))}><EnrollmentPaymentChoice prefix="" service="campus" /><p>{translate("Puedes pagar en efectivo o por transferencia. Al aceptar tu plaza, recibirás por correo el importe, el titular, el IBAN y el concepto, también si eliges efectivo. Si haces una transferencia, envía el justificante por WhatsApp. Paga una sola vez y después de recibir la confirmación.")}</p><Accept name="payment_consent">He leído y acepto las condiciones de pago.</Accept></Section>
        <Section title={step(translate("7 · Imagen y privacidad"))}><p className="text-sm leading-relaxed">{translate("Durante el Campus de Navidad se podrán realizar fotografías o grabaciones con fines informativos, promocionales y de difusión de las actividades de Academy Costa Brava. Puedes rechazar este uso sin impedir la inscripción.")}</p><Choice name="image_consent" label={translate("¿Autorizas la captación y uso de imágenes del jugador en estos términos?")} /><p className="text-sm leading-relaxed">{translate("Academy Costa Brava tratará los datos facilitados para gestionar la participación en el campus y la comunicación con las familias, con medidas de seguridad adecuadas y sin cesión a terceros excepto por obligación legal. Puedes solicitar acceso, rectificación, supresión, oposición y portabilidad en ")}<a href="mailto:costabravaacademy@gmail.com" className="underline">{translate("costabravaacademy@gmail.com")}</a>{translate(".")}</p><Accept name="privacy_consent">{translate("He leído y acepto la ")}<Link href="/privacidad" target="_blank" className="underline">{translate("política de privacidad")}</Link> {translate(" y el tratamiento de datos descrito.")}</Accept></Section>
        <Section title={step(translate("8 · Tu experiencia"))}><label className="block text-sm font-semibold">{translate("¿Por qué habéis elegido el campus? *")}<DraftSelect name="reason" required defaultValue="" className={inputClass}><option value="" disabled>{translate("Selecciona un motivo")}</option>{translate(['Calidad de los entrenamientos', 'Evolución del jugador', 'Ambiente y experiencia', 'Organización y confianza', 'Recomendación', 'Otros'].map(v => <option key={v} value={v}>{translate(v)}</option>))}</DraftSelect></label><Field name="expectations" label={translate("¿Qué esperáis que vuestro hijo/a se lleve de esta experiencia?")} maxLength={1000} /></Section>
        <Section title={step(translate("9 · Condiciones de participación"))}><p className="text-sm">{campus.name} · Academy Costa Brava</p>{translate(participationTerms.map(([title,text],i) => <div key={title}><h3 className="font-bold">{translate(i+1)}{translate(". ")}{translate(title)}</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">{translate(text)}</p></div>))}<Accept name="terms_consent">{translate("He leído y acepto las condiciones de participación.")}</Accept></Section>
        {translate(error && <p role="alert" className="rounded-xl bg-red-50 p-4 font-semibold text-red-800">{translate(error)}</p>)}
        <button type="submit" disabled={pending} className="min-h-14 w-full rounded-xl bg-gold px-6 py-4 text-lg font-bold text-navy disabled:opacity-60">{translate(pending ? 'Enviando…' : 'Enviar inscripción al campus')}</button>
    </form></DraftScope>
}
