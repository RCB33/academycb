'use client'
import { EnrollmentPaymentChoice } from '../../inscripcion/enrollment-payment-choice'
import { FormDraft, DraftNotice, DraftInput, DraftSelect, DraftTextarea, DraftScope, useDraftState, useFormDraft } from '@/components/forms/form-draft'
import { offerTournamentQuote } from '@/lib/offering'
import { BirthDateInput } from '@/components/ui/birth-date-input'
import { useT } from '@/lib/i18n/client'

import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { getEventFamily, submitEventRegistration } from '@/app/actions/event-registrations'
import { registrationStatuses } from '@/lib/christmas-tournaments'
import { PayReceiptButton } from '@/app/portal/(authenticated)/pagos/pay-button'
import { CancelCheckout } from '@/app/portal/(authenticated)/pagos/cancel-checkout'
import { ConfirmationRefresh } from '@/app/admin/stripe/confirmation-refresh'
import { TournamentPackPicker, TournamentPackUpgrade } from '@/components/tournament-pack-picker'
import { EventRegistrationFiles } from '@/components/event-registration-files'

type Family = Awaited<ReturnType<typeof getEventFamily>>
const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-base'
export function EventRegistrationForm(props: ComponentProps<typeof EventRegistrationFields>) {
 return <FormDraft shared="tournaments" owner={props.family.email} storageKey={`academy:draft:tournaments:${props.family.email}`}><EventRegistrationFields {...props} /></FormDraft>
}
function EventRegistrationFields({ family, initialTournament, returnedAttempt }: { family: Family; initialTournament?: string; returnedAttempt?: string }) {
    const translate = useT()
    const christmasTournaments=family.catalog.events

  const [selectedChild, setSelectedChild] = useDraftState<string>('child', '', id => !id || family.children.some(child => child.id === id))
  const [selected, setSelected] = useDraftState<string[]>('tournaments', christmasTournaments.some(t => t.id === initialTournament) ? [initialTournament!] : [], ids => new Set(ids).size === ids.length && ids.every(id => christmasTournaments.some(t => t.id === id)))
  const [category, setCategory] = useDraftState<string>('category', '')
  const [ownsKit, setOwnsKit] = useDraftState<boolean>('ownsKit', true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const feedback = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!busy && message && feedback.current) {
      feedback.current.focus({ preventScroll: true })
      feedback.current.scrollIntoView({ block: 'center' })
    }
  }, [busy, message])
  const [requestId, setRequestId] = useDraftState('requestId', () => crypto.randomUUID())
  const draft = useFormDraft()
  const [showForm, setShowForm] = useDraftState<boolean>('showForm', family.registrations.length === 0)
  const router = useRouter()
  const child = family.children.find(c => c.id === selectedChild)
  const quote = selected.length ? offerTournamentQuote(selected, ownsKit,family.catalog) : null
  const needsKit = selected.some(id => id !== 'champions')
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setRequestId(requestId); setBusy(true); setMessage('')
    const form = new FormData(event.currentTarget)
    const value = (name: string) => String(form.get(name) || '')
    const payload = { payment_choice: value('payment_choice'), offer_version:family.catalog.version, request_id: requestId, child_id: selectedChild || null, child_name: value('child_name'), birth_date: value('birth_date'), guardian_name: value('guardian_name'), phone: value('phone'), club: value('club'), coach: value('coach'), category: value('category'), level: value('level'), tournaments: selected, owns_kit: ownsKit, shirt_size: value('shirt_size'), shorts_size: value('shorts_size'), socks_size: value('socks_size'), champions_clothing: value('champions_clothing') === 'yes', image_consent: value('image_consent') === 'yes', privacy_consent: form.has('privacy'), terms_consent: form.has('terms'), participation_consent: form.has('participation'), notes: value('notes') }
    try {
      if (!await draft.ready()) return
      const result = await submitEventRegistration(payload)
      if (result.error) setMessage(result.error)
      else {
        setMessage('Solicitud recibida. Espera la validación de Academy antes de realizar la transferencia. Puedes adjuntar la ficha federativa en tu solicitud.')
        draft.clear()
        setShowForm(false)
        router.refresh()
      }
    } catch { setMessage('No se pudo confirmar el envío. Vuelve a intentarlo con los mismos datos.') }
    finally { setBusy(false) }
  }
  return <div className="space-y-6"><a href="/inscripcion?service=tournament" className="block rounded-xl border border-gold bg-amber-50 p-4 font-bold text-navy">¿También Academia o Campus? Solicita las tres opciones en un solo formulario →</a><p className="rounded-xl bg-white p-4 text-sm">{translate("Cuenta verificada: ")}<strong>{translate(family.email)}</strong>{translate(". Tus inscripciones se guardan aquí; puedes volver cuando quieras.")}</p>
    {translate(message && <p ref={feedback} tabIndex={-1} role="status" className="scroll-mt-32 rounded-xl border border-amber-300 bg-amber-50 p-5">{translate(message)}</p>)}
    {translate(family.registrations.length > 0 && <section><h2 className="mb-4 text-2xl font-bold">{translate("Mis inscripciones")}</h2><div className="space-y-5">{translate(family.registrations.map(r => <article key={r.id} className="rounded-2xl border bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><h3 className="text-xl font-bold">{translate(r.details.child_name)}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{translate(registrationStatuses[r.status])}</span></div><p className="mt-2">{translate(christmasTournaments.filter(t => (r.approved_tournaments || r.tournaments).includes(t.id)).map(t => t.name).join(' · '))}</p><p className="mt-2 text-sm">{translate("Referencia: ")}<strong>{translate(r.id.slice(0, 8).toUpperCase())}</strong></p><p className="mt-2 font-bold">{translate(r.approved_amount != null ? 'Importe validado' : 'Importe orientativo')}{translate(": ")}{translate(Number(r.approved_amount ?? r.quoted_amount).toFixed(2))} {translate(" €")}</p>
      {translate(r.admin_note && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm">{translate("Academy: ")}{translate(r.admin_note)}</p>)}
      {translate(r.status === 'requested' && <p className="mt-3 text-sm text-amber-800">{translate("Pendiente de revisión de categoría, equipo y disponibilidad. Todavía no hagas la transferencia.")}</p>)}
      {translate(r.status === 'awaiting_payment' && <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm"><strong>{translate("Plaza aceptada · pago pendiente")}</strong><p>{translate("Transferencia bancaria")}</p><p className="mt-2">{translate("Titular: ")}{translate(family.bank?.bank_holder)}</p><p className="mt-2 break-all font-mono">{translate(family.bank?.iban)}</p><p className="mt-2">{translate("Concepto: NAVIDAD ")}{translate(r.id.slice(0, 8).toUpperCase())} {translate(" · ")}{translate(r.details.child_name)}</p><p className="mt-2">{translate("Fecha límite: ")}{translate(r.due_date)}{translate(". Revisa los datos del beneficiario que te muestre tu banco antes de confirmar. Después adjunta el justificante aquí.")}</p></div>)}
      {translate(family.checkoutMode && r.status === 'awaiting_payment' && !family.checkoutAttempts.some(a=>a.registration_id===r.id && a.mode===family.checkoutMode && a.state==='paid') && <PayReceiptButton paymentId={r.id} event test={family.checkoutMode==='test'} />)}
      {translate(family.checkoutAttempts.filter(a=>a.registration_id===r.id && a.mode===family.checkoutMode).map(a=><div key={a.id}>{translate(a.state==='open' && <CancelCheckout kind="event" id={a.id} />)}{translate(a.id===returnedAttempt && <><ConfirmationRefresh pending={['creating','open'].includes(a.state)} />{translate(a.state==='paid' && <p role="status" className="mt-3 text-sm text-green-700">{translate(a.mode==='test' ? 'Prueba confirmada. La inscripción real sigue pendiente.' : 'Pago con tarjeta confirmado.')}</p>)}</>)}</div>))}
      {translate(r.status === 'proof_review' && <p className="mt-3 text-sm">{translate("Justificante recibido. Academy comprobará el ingreso antes de confirmar la plaza. No repitas la transferencia.")}</p>)}
      <EventRegistrationFiles id={r.id} status={r.status} />
    </article>))}</div></section>)}
    {translate(!showForm && <button onClick={() => {setMessage('');setShowForm(true);setSelectedChild('');setSelected([]);setCategory('');setOwnsKit(true);setRequestId(crypto.randomUUID())}} className="rounded-xl bg-gold px-6 py-3 font-bold">{translate("Inscribir a otro hijo")}</button>)}
    {translate(showForm && <form onSubmit={submit} className="space-y-6">
      <DraftNotice />
      <fieldset className="rounded-2xl border bg-white p-6"><legend className="px-2 text-xl font-bold">{translate("1. Jugador y familia")}</legend>
        {translate(family.children.length > 0 && <label className="mb-5 block text-sm font-semibold">{translate("Selecciona un hijo")}<DraftSelect value={selectedChild} onChange={e => setSelectedChild(e.target.value)} className={field}><option value="">{translate("Añadir un nuevo jugador")}</option>{translate(family.children.map(c => <option key={c.id} value={c.id}>{translate(c.full_name)}</option>))}</DraftSelect></label>)}
        <DraftScope name={selectedChild}><div key={selectedChild} className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">{translate("Nombre y apellidos del jugador")}<DraftInput name="child_name" required maxLength={120} defaultValue={child?.full_name || ''} readOnly={!!child} className={field} /></label><BirthDateInput name="birth_date" defaultValue={child?.birth_date || ''} readOnly={!!child?.birth_date}/></div></DraftScope>
        <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">{translate("Nombre y apellidos del tutor")}<DraftInput name="guardian_name" required maxLength={120} defaultValue={family.guardian?.full_name || ''} autoComplete="name" className={field} /></label><label className="text-sm font-semibold">{translate("Teléfono de contacto")}<DraftInput name="phone" type="tel" required maxLength={20} defaultValue={family.guardian?.phone || ''} autoComplete="tel" className={field} /></label><label className="text-sm font-semibold">{translate("Club actual")}<DraftInput name="club" required maxLength={120} placeholder={translate("Club o Sin equipo")} className={field} /></label><label className="text-sm font-semibold">{translate("Entrenador actual (opcional)")}<DraftInput name="coach" maxLength={120} className={field} /></label><label className="text-sm font-semibold">{translate("Categoría")}<DraftSelect name="category" required value={category} onChange={e => { const next = e.target.value; setCategory(next); setSelected(ids => ids.filter(id => christmasTournaments.some(t => t.id === id && (t.categories as readonly string[]).includes(next)))) }} className={field}><option value="" disabled>{translate("Seleccionar")}</option>{translate(['S7','S8','S9','S10','S11','S12','Infantil F11'].map(c => <option key={c} value={c}>{translate(c)}</option>))}</DraftSelect></label><label className="text-sm font-semibold">{translate("Nivel de competición")}<DraftSelect name="level" required defaultValue="" className={field}><option value="" disabled>{translate("Seleccionar")}</option><option value="primera">{translate("Primera")}</option><option value="preferente">{translate("Preferente")}</option><option value="segunda">{translate("Segunda")}</option><option value="otra">{translate("Otro / por confirmar")}</option><option value="sin_equipo">{translate("Sin equipo")}</option></DraftSelect></label></div>
      </fieldset>
      <fieldset id="elige-torneos" tabIndex={-1} className="scroll-mt-32 rounded-2xl border bg-white p-6"><legend className="px-2 text-xl font-bold">{translate("2. Elige tus torneos")}</legend><TournamentPackPicker catalog={family.catalog} selected={selected} category={category} ownsKit={ownsKit} onChange={setSelected} />{translate(quote?.reviewCompatibility && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm">{translate("231 Cup y Champions Dream pueden coincidir el día 27 según el equipo. Puedes enviar tu solicitud: Academy validará la combinación antes de pedir el pago. Si es necesario elegir uno, el importe se recalculará.")}</p>)}</fieldset>
      <fieldset className="rounded-2xl border bg-white p-6"><legend className="px-2 text-xl font-bold">{translate("3. Equipación")}</legend>
        {translate(needsKit && <div className="mb-5 overflow-hidden rounded-xl border bg-slate-50"><Image src="/academy-tournament-kit.png" alt={translate("Equipación Academy: camiseta, pantalón corto y calcetines")} width={1536} height={768} className="h-auto w-full" /><div className="p-4"><h3 className="text-lg font-bold">Viste los colores de Academy · {family.catalog.kit_price} €</h3><p className="mt-2 text-sm text-slate-600">{translate("Equipación obligatoria para 231 Cup y Winter Costa Brava Cup. Si no la tienes, deberás comprar el conjunto completo. Si ya la tienes, no necesitas volver a comprarla.")}</p></div></div>)}
        {translate(needsKit ? <><label className="block text-sm font-semibold">{translate("¿Ya tienes la equipación Academy?")}<DraftSelect value={ownsKit ? 'yes' : 'no'} onChange={e => setOwnsKit(e.target.value === 'yes')} className={field}><option value="yes">{translate("Sí, usaré la que tengo")}</option><option value="no">No, necesito comprarla (+{family.catalog.kit_price} €)</option></DraftSelect></label>{translate(!ownsKit && <div className="mt-4 grid gap-4 sm:grid-cols-3">{translate([['shirt_size','Camiseta'],['shorts_size','Pantalón'],['socks_size','Calcetines']].map(([name,label]) => <label key={name} className="text-sm font-semibold">{translate(label)}<DraftInput name={name} required maxLength={20} placeholder={translate(name === 'socks_size' ? 'Ej. 35–38' : 'Ej. 10 años / M')} className={field} /></label>))}</div>)}<p className="mt-3 text-sm text-slate-600">{translate("Se cobra una sola equipación por jugador, aunque participe en varios torneos. Academy comprobará las tallas disponibles.")}</p></> : <p className="text-sm">{translate("En Champions Dream no necesitas comprar la equipación Academy.")}</p>)}
        {translate(selected.includes('champions') && <label className="mt-5 block text-sm font-semibold">{translate("¿Quieres utilizar la ropa que facilita Champions Dream?")}<DraftSelect name="champions_clothing" className={field}><option value="no">{translate("No")}</option><option value="yes">{translate("Sí")}</option></DraftSelect><span className="mt-2 block font-normal text-slate-600">{translate("Sin selección de talla, según lo que entregue el organizador. Se devuelve al terminar.")}</span></label>)}
      </fieldset>
      <fieldset className="space-y-4 rounded-2xl border bg-white p-6"><legend className="px-2 text-xl font-bold">{translate("4. Autorizaciones y envío")}</legend>
        <label className="block text-sm font-semibold">{translate("Uso de imágenes por Academy")}<DraftSelect name="image_consent" required defaultValue="" className={field}><option value="" disabled>{translate("Elige una opción")}</option><option value="yes">{translate("Sí, autorizo")}</option><option value="no">{translate("No autorizo")}</option></DraftSelect><span className="mt-2 block font-normal text-slate-600">{translate("Fotografías y vídeos de la actividad para información y promoción de Academy en su web y redes. Esta decisión no autoriza automáticamente a otros organizadores. ")}<Link href="/autorizacion-imagen" className="underline" target="_blank">{translate("Consultar información")}</Link>{translate(".")}</span></label>
        <label className="flex gap-3 text-sm"><DraftInput type="checkbox" name="participation" required className="mt-1" /><span>{translate("Declaro que soy padre, madre o tutor autorizado y autorizo la participación del jugador en los torneos que confirme Academy.")}</span></label>
        <label className="flex gap-3 text-sm"><DraftInput type="checkbox" name="privacy" required className="mt-1" /><span>{translate("He leído la ")}<Link href="/privacidad" target="_blank" className="underline">{translate("información de privacidad")}</Link> {translate(" sobre la gestión de la inscripción y los datos facilitados.")}</span></label>
        <EnrollmentPaymentChoice prefix="" service="tournament" />
        <label className="flex gap-3 text-sm"><DraftInput type="checkbox" name="terms" required className="mt-1" /><span>{translate("Acepto las ")}<Link href="/terminos" target="_blank" className="underline">{translate("condiciones")}</Link> {translate(" y entiendo que esta solicitud no confirma plaza. Academy revisará equipo, documentación y disponibilidad antes del pago. La transferencia se validará manualmente.")}</span></label>
        <label className="block text-sm font-semibold">{translate("Observaciones (opcional)")}<DraftTextarea name="notes" maxLength={1500} className={field} placeholder={translate("Dudas de categoría, disponibilidad… No incluyas información médica aquí.")} /></label>
        <p className="text-sm text-slate-600">{translate("Después del envío podrás adjuntar la ficha federativa y, si se solicita, otros documentos. No es necesario volver a crear la ficha del jugador en próximas inscripciones.")}</p>
      </fieldset>
      <div className="rounded-2xl bg-navy p-6 text-white"><h2 className="text-xl font-bold">{translate("Resumen por jugador")}</h2><p className="mt-3">{translate("Torneos: ")}{translate(quote?.tournaments || 0)} {translate(" € · Equipación: ")}{translate(quote?.kit || 0)} {translate(" €")}</p><p className="mt-2 text-3xl font-bold text-gold">{translate("Total orientativo: ")}{translate(quote?.total || 0)} {translate(" €")}</p>{quote && selected.length > 1 && <p aria-live="polite" className="mt-3 font-bold text-emerald-300">{translate('Ahorras')} {selected.length * family.catalog.prices[0] - quote.tournaments} € {translate('en torneos frente al precio individual.')}</p>}<TournamentPackUpgrade catalog={family.catalog} selected={selected} category={category} ownsKit={ownsKit} onChange={setSelected} /><p className="mt-3 text-sm text-slate-300">{translate("No pagues todavía. Primero revisaremos la solicitud y te mostraremos la selección validada y los datos de transferencia.")}</p>
        {!selected.length && <a id="torneos-pendientes" href="#elige-torneos" className="mt-3 inline-flex min-h-11 items-center font-bold text-gold underline underline-offset-4">
          {translate('Selecciona al menos un torneo.')}
        </a>}
        <button aria-describedby={!selected.length ? 'torneos-pendientes' : undefined} disabled={busy || !selected.length} className="mt-5 w-full rounded-xl bg-gold p-4 font-bold text-navy disabled:opacity-50">{translate(busy ? 'Enviando…' : 'Enviar solicitud de inscripción')}</button></div>
    </form>)}
  </div>
}
