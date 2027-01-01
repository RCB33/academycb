'use client'

import { fullJanuary2027Fee } from '@/lib/offering'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { CalendarDays, Check, RefreshCw, ChevronLeft, Mail, ShieldCheck, UserRound } from 'lucide-react'
import { convertEnrollmentRequest } from '@/app/actions/enrollment'
import { refreshAcademyRequestReview, saveAcademyReviewDraft } from '@/app/actions/academy-request-review'
import { academyReviewInitial, academyReviewDraftSchema, retainedAcademyReviewInput, reviewedAcademyQuote, reviewedPaymentSchedule, type AcademyRequestReviewContext } from '@/lib/academy-request-review'
import { pastIncorporation, historyReviewMessage } from '@/lib/enrollment-history'
import { academyCashInstructions } from '@/lib/academy-cash-instructions'

const euros = (n: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n)
const dateLabel = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function showReviewFeedback(element: HTMLElement | null) {
  if (!element) return
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'center' })
}

export function AcademyRequestReview({ context: initialContext }: { context: AcademyRequestReviewContext }) {
  const [context, setContext] = useState(initialContext)
  const [reviewMessage, setReviewMessage] = useState('')
  const [closed, setClosed] = useState(false)
  const inFlight = useRef(false)
  const r = context.request, d = r.academy_details
  const initial=academyReviewInitial(initialContext)
  const [startDate, setStartDate] = useState(initial.startDate)
  const [chargeEnrollment, setChargeEnrollment] = useState(initial.chargeEnrollment)
  const [chargePlus, setChargePlus] = useState(initial.chargePlus)
  const [monthlyPrice, setMonthlyPrice] = useState(String(initial.monthlyPrice))
  const [paymentChoice, setPaymentChoice] = useState(initial.paymentChoice)
  const [priceReason, setPriceReason] = useState(initial.priceReason)
  const [paidMonths, setPaidMonths] = useState<{month:string;paid_date:string}[]>(initial.paidMonths)
  const [historyReviewed, setHistoryReviewed] = useState(false)
  const today = new Date().toLocaleDateString('en-CA', {timeZone:'Europe/Madrid'})
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [accepted, setAccepted] = useState(false), [notice, setNotice] = useState('')
  const [equipmentReviewed,setEquipmentReviewed]=useState(false)
  const [savingDraft,setSavingDraft]=useState(false)
  const [draftConflict,setDraftConflict]=useState<AcademyRequestReviewContext | null>(null)
  let quote: ReturnType<typeof reviewedAcademyQuote> | null = null
  try { quote = reviewedAcademyQuote(context, startDate, chargeEnrollment, chargePlus, Number(monthlyPrice)) } catch { /* Invalid or incomplete date: keep acceptance disabled. */ }
  const historical = pastIncorporation(startDate, today)
  const schedule = quote ? reviewedPaymentSchedule(quote,startDate,paidMonths,today) : null
  const reviewPending = historical && !historyReviewed
  const paymentReviewValid = historyReviewed && (!d.equipment || equipmentReviewed) && (Number(monthlyPrice) === d.plan.price || priceReason.trim().length >= 5)
    && paidMonths.every(p=>p.paid_date && p.paid_date <= today && schedule?.months.some(m=>m.month===p.month) && p.month<=today.slice(0,7))
  const draftInput={startDate,chargeEnrollment,chargePlus,monthlyPrice:Number(monthlyPrice),paymentChoice,priceReason,paidMonths}
  const draftValid=!!quote&&academyReviewDraftSchema.safeParse(draftInput).success
  const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7'

  async function updateReview() {
    const result = await refreshAcademyRequestReview(r.id)
    if (!result.success) {
      setError(result.error)
      if ('closed' in result && result.closed) setClosed(true)
      return
    }
    // Keep the original revision and all fields until the administrator chooses.
    if(result.context.review_draft?.saved_at!==context.review_draft?.saved_at){
      setHistoryReviewed(false);setEquipmentReviewed(false)
      setDraftConflict(result.context);setError('');setReviewMessage('');return
    }
    const retained = retainedAcademyReviewInput(result.context, startDate, chargeEnrollment, chargePlus)
    setHistoryReviewed(false)
    setEquipmentReviewed(false)
    setContext(result.context)
    setStartDate(retained.startDate)
    setChargeEnrollment(retained.chargeEnrollment)
    setChargePlus(retained.chargePlus)
    setError('')
    setReviewMessage('Revisión actualizada. Hemos conservado tus cambios compatibles con la ficha actual. Comprueba el resumen y pulsa «Aceptar plaza y enviar bienvenida» para confirmar. Todavía no se ha enviado ningún correo.')
  }

  function resolveDraftConflict(choice: 'saved' | 'local') {
    if(!draftConflict||inFlight.current||closed)return
    const latest=draftConflict
    if(choice==='saved'){
      const restored=academyReviewInitial(latest)
      setStartDate(restored.startDate);setChargeEnrollment(restored.chargeEnrollment);setChargePlus(restored.chargePlus);setMonthlyPrice(String(restored.monthlyPrice));setPaymentChoice(restored.paymentChoice);setPriceReason(restored.priceReason);setPaidMonths(restored.paidMonths)
      setReviewMessage(latest.review_draft?'Has elegido la revisión guardada más reciente. Comprueba los importes antes de continuar.':'Has elegido volver a los datos de la solicitud actual. Comprueba los importes antes de continuar.')
    }else{
      const retained=retainedAcademyReviewInput(latest,startDate,chargeEnrollment,chargePlus)
      setStartDate(retained.startDate);setChargeEnrollment(retained.chargeEnrollment);setChargePlus(retained.chargePlus)
      setReviewMessage('Has elegido tus cambios de esta pestaña. Se respetan las fechas y exenciones de la ficha actual. Comprueba los importes y los meses antes de volver a guardar o aceptar; la revisión guardada más reciente no se ha modificado.')
    }
    setContext(latest);setDraftConflict(null);setHistoryReviewed(false);setEquipmentReviewed(false);setError('')
  }

  async function refreshReview() {
    if (inFlight.current || draftConflict) return
    inFlight.current = true; setBusy(true); setError(''); setReviewMessage('')
    try { await updateReview() }
    catch { setError('No se pudo actualizar la revisión. Conservamos tus cambios; vuelve a intentarlo.') }
    finally { inFlight.current = false; setBusy(false) }
  }

  async function saveDraft() {
    if(inFlight.current||closed||draftConflict||!draftValid)return
    inFlight.current=true;setBusy(true);setSavingDraft(true);setError('');setReviewMessage('')
    try {
      const result=await saveAcademyReviewDraft(r.id,context.revision,draftInput)
      if(!result.success){setError(result.error);return}
      const saved=academyReviewInitial(result.context)
      setContext(result.context);setStartDate(saved.startDate);setChargeEnrollment(saved.chargeEnrollment);setChargePlus(saved.chargePlus);setMonthlyPrice(String(saved.monthlyPrice));setPaymentChoice(saved.paymentChoice);setPriceReason(saved.priceReason);setPaidMonths(saved.paidMonths);setHistoryReviewed(false);setEquipmentReviewed(false)
      // Do not turn a provisional draft into a confirmation on reopen.
      setReviewMessage('Revisión guardada. Puedes salir y retomarla más tarde. No se ha aceptado la plaza, creado recibos ni enviado ningún correo.')
    } catch {setError('No se pudo confirmar el guardado. Actualiza la revisión antes de reintentar.')}
    finally {inFlight.current=false;setBusy(false);setSavingDraft(false)}
  }

  async function accept() {
    if (inFlight.current || closed || draftConflict || !quote || !paymentReviewValid) return
    inFlight.current = true
    setBusy(true); setError(''); setReviewMessage('')
    try {
      const result = await convertEnrollmentRequest(r.id, { startDate, chargeEnrollment, chargePlus, revision: context.revision, paymentReview:{monthly_price:Number(monthlyPrice),payment_choice:paymentChoice as 'cash'|'monthly_card',price_reason:priceReason,paid_months:paidMonths,history_reviewed:historyReviewed,equipment_reviewed:equipmentReviewed,january_2027_full_fee: fullJanuary2027Fee(startDate)} })
      if (!result.success) {
        if ('reviewStale' in result && result.reviewStale) await updateReview()
        else setError(result.error || 'No se pudo aceptar la plaza.')
        return
      }
      setAccepted(true); setNotice(result.notice || 'Plaza aceptada. Revisa el envío en Estado de correos.')
    } catch { setError('No se ha podido confirmar el resultado. Recarga la solicitud para comprobar su estado antes de reintentar.') }
    finally { inFlight.current = false; setBusy(false) }
  }

  return <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
    <Link href="/admin/solicitudes" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600"><ChevronLeft size={16} /> Solicitudes</Link>
    <header className="rounded-2xl bg-navy p-6 text-white sm:p-8">
      <span className="text-xs font-bold uppercase tracking-widest text-gold">Academia · Revisión de plaza</span>
      <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{r.child_name}</h1>
      <p className="mt-2 text-sm text-slate-200">Revisa la cuota, la forma de pago, los meses abonados, la matrícula, el Plus y la equipación antes de enviar la bienvenida.</p>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm"><span className="flex items-center gap-2"><UserRound size={16} /> {r.guardian_name}</span><span className="break-all">{r.email}</span><span>{r.phone}</span></div>
    </header>

    {accepted ? <section className={card} role="status">
      <Check className="mb-3 h-10 w-10 rounded-full bg-emerald-100 p-2 text-emerald-700" />
      <h2 className="text-xl font-bold text-navy">Plaza aceptada con los importes revisados</h2>
      <p className="mt-3 text-sm text-slate-600">{notice}</p>
      <p className="mt-2 text-sm text-slate-600">La bienvenida utiliza esta fecha y este desglose. Puedes comprobar su envío en Estado de correos.</p>
      {d.family_batch_id && <Link href={`/admin/solicitudes/familia/${d.family_batch_id}`} className="mt-4 block font-bold text-navy underline">Ver estado y enlace del pago familiar</Link>}
      <Link href="/admin/solicitudes" className="mt-5 inline-flex rounded-xl bg-navy px-5 py-3 font-bold text-white">Volver a solicitudes</Link>
    </section> : <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-5">
        <section className={`${card} border-emerald-200`}>
          <h2 className="flex items-center gap-2 font-bold text-navy"><ShieldCheck size={18} /> Comprobación de fichas</h2>
          <p className="mt-3 text-sm text-slate-600">{context.child_id
            ? 'Este jugador ya existe. Se reutilizarán su ficha y su vínculo familiar, conservando su historial.'
            : context.identity?.guardian_id
              ? 'El tutor ya existe. Se conservará su cuenta y se añadirá únicamente la ficha del nuevo jugador.'
              : 'No hay una ficha coincidente. Se crearán las fichas de esta familia al aceptar.'}</p>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold text-navy">
            {context.child_id && <Link className="underline" href={`/admin/crm/alumnos/${context.child_id}`}>Ver ficha del jugador</Link>}
            {context.identity?.guardian_id && <Link className="underline" href="/admin/crm/tutores">Revisar tutor existente</Link>}
          </div>
          <p className="mt-3 text-xs text-slate-500">Los datos se vuelven a comprobar al aceptar. Una coincidencia dudosa bloquea el alta para revisarla antes de crear otra ficha.</p>
        </section>
        <section className={card}>
          <h2 className="font-bold text-navy">La plaza solicitada</h2>
          {d.family_batch_id && <Link href={`/admin/solicitudes/familia/${d.family_batch_id}`} className="mt-3 block rounded-xl bg-amber-50 p-3 text-sm font-semibold text-navy underline">Pago familiar conjunto · Revisar las plazas de los hermanos. El enlace reúne los importes cuando estén todas resueltas.</Link>}
          {d.admin_completion && <Link href={`/admin/solicitudes/academia/${r.id}/completar`} className="mt-2 inline-flex text-sm font-semibold text-navy underline">Cambiar plan, grupos o pago</Link>}
          <p className="mt-3 text-sm font-semibold">{d.plan.name}</p>
          {d.groups.map(g => <p key={g.id} className="mt-2 text-sm text-slate-600">{g.name} · {g.public_offer.day} · {g.schedule}</p>)}
          <p className="mt-3 text-sm text-slate-600">Pago: <strong>{d.payment_choice === 'monthly_card' ? 'Tarjeta · Stripe' : d.payment_choice === 'cash' ? 'Efectivo' : d.payment_choice}</strong></p>
          <p className="mt-2 text-sm text-slate-600">Plus anual: <strong>{d.quote.plus === 50 ? 'Solicitado · 50 € · pago único' : 'No solicitado'}</strong></p>
          {d.equipment && <div className="mt-3 rounded-xl border border-gold/40 bg-amber-50 p-4 text-sm"><strong>Equipación de entrenamiento obligatoria</strong><p className="mt-2">{d.equipment.name}</p>{d.equipment.owns?<p className="mt-2 font-semibold">La familia declara que ya la tiene · 0 € · pendiente de comprobación.</p>:<><p className="mt-2">Talla <strong>{d.equipment.size}</strong> · Número de pie (EU): <strong>{d.equipment.foot_size}</strong></p><p className="mt-1">{euros(d.equipment.price)} · pago único, incluido con el alta.</p><p className="mt-2 text-xs text-slate-600">Comprueba la talla y coordina la entrega con la familia antes de aceptar.</p></>}</div>}
          {r.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{r.notes}</p>}
        </section>
        <fieldset disabled={busy || !!draftConflict} className={`${card} space-y-6 disabled:opacity-70`}>
          <div>
            <label htmlFor="review-start-date" className="flex items-center gap-2 font-bold text-navy"><CalendarDays size={18} /> Día de incorporación</label>
            <p className="mt-2 text-sm text-slate-500">Es el día que empieza a entrenar. De él depende la primera cuota.</p>
            <input id="review-start-date" type="date" required min={d.plan.season_start} max={d.plan.season_end} value={startDate} onChange={e => {setStartDate(e.target.value);setHistoryReviewed(false)}} className="mt-3 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-navy focus:outline-gold" />
            <p className="mt-2 text-xs text-slate-500">Fecha solicitada: {dateLabel(d.start_date)}</p>
            {!quote && <p className="mt-2 text-sm text-red-700">Elige una fecha entre {dateLabel(d.plan.season_start)} y {dateLabel(d.plan.season_end)}.</p>}
          </div>
          <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
            <label className="text-sm font-bold text-navy">Cuota mensual acordada (€)<input type="number" min="0.01" max="10000" step="0.01" value={monthlyPrice} onChange={e=>{setMonthlyPrice(e.target.value);setHistoryReviewed(false)}} className="mt-2 min-h-12 w-full rounded-xl border p-3"/><span className="mt-1 block text-xs font-normal text-slate-500">Cuota solicitada: {euros(d.plan.price)}</span></label>
            <label className="text-sm font-bold text-navy">Forma de pago de las cuotas pendientes<select value={paymentChoice} onChange={e=>{setPaymentChoice(e.target.value==='cash'?'cash':'monthly_card');setHistoryReviewed(false)}} className="mt-2 min-h-12 w-full rounded-xl border bg-white p-3"><option value="monthly_card">Tarjeta · Stripe mensual</option><option value="cash">Efectivo</option></select></label>
          </div>
          {Number(monthlyPrice)!==d.plan.price && <label className="block text-sm font-bold text-navy">Motivo de la cuota acordada<input value={priceReason} maxLength={500} onChange={e=>setPriceReason(e.target.value)} placeholder="Por ejemplo, descuento acordado con la familia" className="mt-2 min-h-12 w-full rounded-xl border p-3"/></label>}
          {schedule && <div className="space-y-3 border-t pt-5">
            <h2 className="font-bold text-navy">Mensualidades ya pagadas en efectivo</h2>
            <p className="text-sm text-slate-500">Marca solo los meses que ya has cobrado e indica la fecha real. Al aceptar se registrará ese ingreso y Stripe no volverá a cobrarlos. Si ya constan en la ficha, revísalos allí para evitar duplicados.</p>
            {schedule.months.filter(m=>m.month<=today.slice(0,7)).map(m=>{
              const paid=paidMonths.find(p=>p.month===m.month)
              return <div key={m.month} className="rounded-xl border p-3"><label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={Boolean(paid)} onChange={e=>{setPaidMonths(rows=>e.target.checked?[...rows,{month:m.month,paid_date:''}]:rows.filter(p=>p.month!==m.month));setHistoryReviewed(false)}} className="h-5 w-5 shrink-0"/><span><strong>{dateLabel(m.month+'-01').replace(/^1 de /,'')}</strong> · {euros(m.amount)}<span className="block text-xs text-slate-500">{paid?'Pagado en efectivo · no cobrar con Stripe':'Pendiente de pago'}</span></span></label>{paid&&<label className="mt-3 block text-sm">Fecha del pago en efectivo<input type="date" required max={today} value={paid.paid_date} onChange={e=>{setPaidMonths(rows=>rows.map(p=>p.month===m.month?{...p,paid_date:e.target.value}:p));setHistoryReviewed(false)}} className="mt-1 min-h-12 w-full rounded-xl border p-3"/></label>}</div>
            })}
            {paidMonths.some(p=>!schedule.months.some(m=>m.month===p.month))&&<p role="alert" className="text-sm text-red-700">La fecha de incorporación ha cambiado. <button type="button" className="underline" onClick={()=>{setPaidMonths(rows=>rows.filter(p=>schedule.months.some(m=>m.month===p.month)));setHistoryReviewed(false)}}>Retirar los meses que quedan fuera y revisar de nuevo</button>.</p>}
            {!schedule.months.some(m=>m.month<=today.slice(0,7))&&<p className="text-sm text-slate-500">La incorporación es futura; todavía no hay mensualidades anteriores que revisar.</p>}
          </div>}
          <div className="border-t pt-5">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={chargeEnrollment} disabled={context.fee_exempt || d.plan.enrollment_fee === 0} onChange={e => {setChargeEnrollment(e.target.checked);setHistoryReviewed(false)}} className="mt-1 h-5 w-5 shrink-0 accent-[#c9a830]" />
              <span><strong className="block text-navy">Cobrar matrícula · {euros(d.plan.enrollment_fee)}</strong><span className="mt-1 block text-sm text-slate-500">Desmarca esta casilla si ya es jugador de la Academy y no le corresponde matrícula.</span></span>
            </label>
            {!chargeEnrollment && <p className="mt-3 flex gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><ShieldCheck size={18} className="shrink-0" />{context.fee_exempt ? 'Sin matrícula: ya consta historial de Academia o una matrícula registrada.' : 'Sin matrícula. Se enviará la cuota de incorporación y los extras que correspondan.'}</p>}
          </div>
          {d.quote.plus === 50 && <div className="border-t pt-5">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={chargePlus} disabled={context.plus_recorded} onChange={e => {setChargePlus(e.target.checked);setHistoryReviewed(false)}} className="mt-1 h-5 w-5 shrink-0 accent-[#c9a830]" />
              <span><strong className="block text-navy">Cobrar Plan Plus · {euros(50)}</strong><span className="mt-1 block text-sm text-slate-500">Desmarca esta casilla si ya ha pagado el Plan Plus de esta temporada.</span></span>
            </label>
            {!chargePlus && <p className="mt-3 flex gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><ShieldCheck size={18} className="shrink-0" />{context.plus_recorded ? 'El Plus ya consta registrado; no se añade de nuevo.' : 'Plus ya pagado según administración. No se añadirá otro cobro de 50 €.'}</p>}
          </div>}
          {d.equipment&&<label className="flex items-start gap-3 rounded-xl border border-gold/40 bg-amber-50 p-4 text-sm"><input type="checkbox" checked={equipmentReviewed} onChange={e=>setEquipmentReviewed(e.target.checked)} className="mt-1 h-5 w-5 shrink-0"/><span>{d.equipment.owns?'He comprobado que el jugador ya tiene la equipación oficial. No se le cobra otra.':'He comprobado la talla y el número de pie de la equipación y coordinaré su entrega. Se incluye una sola vez en el pago inicial.'}</span></label>}
          <label className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm"><input type="checkbox" checked={historyReviewed} onChange={e=>setHistoryReviewed(e.target.checked)} className="mt-1 h-5 w-5 shrink-0"/><span>He comprobado cuota, forma de pago, matrícula, Plus, equipación y talla cuando corresponda, y todos los meses mostrados. Los meses no marcados siguen pendientes; los marcados se han cobrado en efectivo y no están registrados previamente.</span></label>
        </fieldset>
      </div>
      <section className={`${card} lg:sticky lg:top-6`}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500"><Mail size={16} /> Así lo recibirá la familia</div>
        <h2 className="mt-4 text-xl font-bold text-navy">Tu plaza en la Academy está confirmada</h2>
        <p className="mt-2 text-sm text-slate-500">Resumen del correo de bienvenida que se enviará al aceptar.</p>
        {quote && <>
          <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-navy">Incorporación: <strong>{dateLabel(startDate)}</strong></p>
          {paidMonths.length>0&&<p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Pagado en efectivo: <strong>{euros(schedule?.paidTotal ?? 0)}</strong> · {paidMonths.map(p=>p.month).join(', ')}. No se cobrará de nuevo.</p>}
          {paymentChoice==='monthly_card'&&schedule?.dueNow===0&&<p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold">{schedule.future.length?`Sin cargo ahora. La familia guardará su tarjeta en Stripe y el primer cobro será el ${dateLabel(schedule.future[0].due_date)}: ${euros(schedule.future[0].amount)}.`:'Todas las cuotas están pagadas. No se creará una suscripción.'}</p>}
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-3"><dt>Primera cuota <span className="ml-1 rounded-full bg-amber-100 px-2 py-1 font-bold text-amber-900">{quote.percent} %</span></dt><dd className="font-semibold">{euros(quote.first_month)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Matrícula{quote.enrollment_fee === 0 ? ' · exenta' : ''}</dt><dd className="font-semibold">{euros(quote.enrollment_fee)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Plus anual{quote.plus > 0 ? ' · pago único' : d.quote.plus === 50 ? (context.plus_recorded ? ' · ya registrado' : ' · ya pagado; no se cobra') : ' · no solicitado'}</dt><dd className="font-semibold">{euros(quote.plus)}</dd></div>
            {d.equipment && <div className="flex justify-between gap-3"><dt>Equipación · {d.equipment.owns?'ya la tiene':`talla ${d.equipment.size} · pie ${d.equipment.foot_size} · pago único`}</dt><dd className="font-semibold">{euros(quote.equipment)}</dd></div>}
            <div className="flex items-center justify-between gap-3 border-t pt-4 text-navy"><dt className="font-bold">{paymentChoice==='monthly_card'?'Pendiente al completar Stripe':'Pendiente de pago'}</dt><dd className="text-3xl font-bold">{euros(schedule?.dueNow ?? quote.first_total)}</dd></div>
          </dl>
          {!reviewPending && paymentChoice === 'monthly_card' && (schedule?.dueNow ?? 0)>0 && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-950"><strong>Se cobra al completar Stripe.</strong> Se incluyen solo los conceptos pendientes indicados. Los meses marcados como pagados en efectivo quedan fuera.</p>}
          {!reviewPending && paymentChoice === 'cash' && (schedule?.dueNow ?? 0)>0 && <p className="mt-4 whitespace-pre-line rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-950">{academyCashInstructions(schedule?.dueNow ?? quote.first_total, startDate)}</p>}
          <p className="mt-4 text-xs leading-relaxed text-slate-500">{schedule?.future.length ? `Después: ${euros(quote.monthly_price)}/mes desde ${dateLabel(schedule.future[0].due_date)} hasta el final de temporada (${dateLabel(quote.season_end)}).` : 'Último mes de la temporada: sin mensualidades posteriores.'}</p>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">Enero de 2027 por recuperación de festivos · 1–8 al 100 % · 9–15 al 75 % · 16–22 al 50 % · 23–31 al 25 %. Resto de meses: días 1–7: 100 % · 8–15: 75 % · 16–22: 50 % · 23–fin: 25 %.</p>
        </>}
        {reviewPending && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm"><strong>Revisión de pagos anteriores obligatoria</strong><p className="mt-2">{historyReviewMessage}</p><p className="mt-2">Completa los meses abonados y confirma la revisión en esta pantalla antes de aceptar. Así se registran esos pagos y se prepara la tarjeta solo para los importes pendientes.</p></div>}
        {draftConflict && <DraftConflictChoice local={{...draftInput,monthlyPrice}} latest={draftConflict} busy={busy} onChoose={resolveDraftConflict} />}
        {context.review_draft && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Hay una revisión guardada. Comprueba de nuevo los datos y las casillas antes de aceptar.</p>}
        <button type="button" disabled={busy || closed || !!draftConflict || !draftValid} onClick={saveDraft} className="mt-6 min-h-12 w-full rounded-xl border border-navy bg-white px-4 py-3 font-bold text-navy disabled:opacity-50">{savingDraft?'Guardando revisión…':'Guardar revisión'}</button>
        <p className="mt-2 text-center text-xs text-slate-500">Guarda fecha, cuota, forma de pago, matrícula, Plus y meses anotados, sin aceptar ni cobrar.</p>
        {reviewMessage && <p ref={showReviewFeedback} tabIndex={-1} role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">{reviewMessage}</p>}
        {error && <div className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700"><p ref={showReviewFeedback} tabIndex={-1} role="alert">{error}</p>{!closed && !draftConflict && <button type="button" disabled={busy} onClick={refreshReview} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 font-semibold disabled:opacity-50"><RefreshCw size={16} />Actualizar revisión y comprobar cambios</button>}</div>}
        <button type="button" disabled={busy || closed || !!draftConflict || !quote || !paymentReviewValid} onClick={accept} className="mt-6 min-h-12 w-full rounded-xl bg-gold px-4 py-3 font-bold text-navy transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50">{busy && !savingDraft ? 'Aceptando plaza…' : 'Aceptar plaza y enviar bienvenida'}</button>
        <p className="mt-3 text-center text-xs leading-relaxed text-slate-500">Se vincula el jugador, se registran los pagos en efectivo que has confirmado y se crean los recibos pendientes. La familia recibe el resumen revisado.</p>
      </section>
    </div>}
  </div>
}

function DraftConflictChoice({local,latest,busy,onChoose}:{local:Omit<ReturnType<typeof academyReviewInitial>,'monthlyPrice'> & {monthlyPrice:string};latest:AcademyRequestReviewContext;busy:boolean;onChoose:(choice:'saved'|'local')=>void}) {
  const saved=academyReviewInitial(latest)
  const details=(title:string,value:typeof local)=> <div className="min-w-0 rounded-lg border border-amber-200 bg-white p-3"><h4 className="font-bold">{title}</h4><dl className="mt-2 space-y-1 break-words text-xs">
    <div><dt className="font-semibold">Incorporación</dt><dd>{value.startDate || 'Sin fecha'}</dd></div>
    <div><dt className="font-semibold">Cuota mensual (€)</dt><dd>{value.monthlyPrice || 'Sin importe'}</dd></div>
    <div><dt className="font-semibold">Forma de pago</dt><dd>{value.paymentChoice==='cash'?'Efectivo':'Tarjeta · Stripe'}</dd></div>
    <div><dt className="font-semibold">Cobrar matrícula / Plus</dt><dd>{value.chargeEnrollment?'Sí':'No'} / {value.chargePlus?'Sí':'No'}</dd></div>
    <div><dt className="font-semibold">Motivo de cuota</dt><dd className="whitespace-pre-wrap">{value.priceReason || 'Sin motivo'}</dd></div>
    <div><dt className="font-semibold">Meses anotados</dt><dd>{value.paidMonths.length?value.paidMonths.map(p=><div key={p.month}>{p.month} · {p.paid_date || 'Sin fecha de pago'}</div>):'Ninguno'}</dd></div>
  </dl></div>
  return <section role="alert" ref={showReviewFeedback} tabIndex={-1} className="mt-5 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
    <h3 className="font-bold">Hay otra versión de esta revisión</h3>
    <p>{latest.review_draft?'Se ha guardado otra revisión desde que abriste esta pestaña.':'La revisión guardada ya no está disponible.'} No hemos descartado tus cambios ni sustituido la revisión guardada. Elige qué versión usar antes de continuar.</p>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">{details('Tus cambios de esta pestaña',local)}{details(latest.review_draft?'Revisión guardada más reciente':'Datos actuales de la solicitud',{...saved,monthlyPrice:String(saved.monthlyPrice)})}</div>
    <p className="text-xs">Si conservas tus cambios, se ajustarán las fechas y exenciones incompatibles con la ficha actual. Elegir una versión no guarda ni acepta la plaza. Después podrás guardar la revisión o aceptar tras comprobar los datos.</p>
    <button type="button" disabled={busy} onClick={()=>onChoose('local')} className="min-h-12 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold disabled:opacity-50">Conservar mis cambios</button>
    <button type="button" disabled={busy} onClick={()=>onChoose('saved')} className="min-h-12 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold disabled:opacity-50">{latest.review_draft?'Cargar revisión guardada y descartar mis cambios':'Cargar datos actuales y descartar mis cambios'}</button>
  </section>
}
