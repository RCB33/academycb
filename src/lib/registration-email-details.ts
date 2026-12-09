import { historyReviewMessage, pastIncorporation } from '@/lib/enrollment-history'
import { travelTournamentDetailsSchema, travelTournamentSummary } from '@/lib/travel-tournament'
import 'server-only'
import { paymentChoicesText, requestedPaymentChoices } from '@/lib/enrollment-payment'
import { receiptBalance } from '@/lib/receipt-balance'
import { createAdminClient } from '@/lib/supabase/admin'
import { familyBillingEmail } from '@/lib/family-billing'
import { academyCashInstructions } from '@/lib/academy-cash-instructions'

export function familyAccessMessage(access?:string) {
 const link='Portal familiar: https://www.academycostabrava.com/portal'
 if(access==='invited') return `${link}\nTe hemos enviado un correo separado con tu código de bienvenida. Entra en https://www.academycostabrava.com/portal/codigo?type=invite con el email de la inscripción y ese código. A continuación tendrás que crear tu contraseña personal. Después podrás entrar cuando quieras con tu email y contraseña. Si no encuentras el código, revisa también spam o solicita uno nuevo desde el portal.`
 if(access==='existing') return `${link}\nEntra con tu correo y contraseña habituales. Si no la recuerdas, solicita un código de recuperación: lo recibirás en este mismo email y podrás crear una contraseña nueva. No cambiaremos tu contraseña por inscribir a otro hijo/a.`
 return `${link}\nLa plaza está aceptada. El equipo está revisando tu acceso familiar y te avisará cuando esté listo. Puedes contactar por WhatsApp para organizar el pago.`
}
export type RegistrationEmailDetails={welcome?:boolean;familyAccess?:string;subject:string;message:string;action?:{label:string;href:string}}
export async function registrationEmailDetails(source:string,id:string,kind:string,recipient?:string):Promise<RegistrationEmailDetails|null> {
  const db=createAdminClient()
  const contact='\n\nAcademy Costa Brava · costabravaacademy@gmail.com\nWhatsApp: https://wa.me/34691179600'
  const transfer=async(amount:number,name:string,label='Importe pendiente')=>{
    const {data,error}=await db.from('event_campaign_settings').select('bank_holder,iban').eq('id','christmas-2026').single()
    if(error||!data?.iban||!data?.bank_holder?.trim()) throw new Error('Payment instructions unavailable')
    return `${label}: ${amount.toFixed(2)} €\nTransferencia bancaria\n${data.bank_holder?'Titular: '+data.bank_holder+'\n':''}IBAN: ${data.iban}\nConcepto: ${name} · ${id.slice(0,8).toUpperCase()}\nDespués de realizar la transferencia, envía el justificante a https://wa.me/34691179600 indicando el nombre del jugador. Comprobaremos el ingreso; una captura no equivale a un pago recibido.`
  }
  const academyPayment=(amount:number)=>`Importe inicial pendiente: ${amount.toFixed(2)} €.\nAcademia ofrece dos opciones: suscripción mensual con tarjeta mediante Stripe o pago en efectivo.\n¿Prefieres efectivo? Contacta por WhatsApp: https://wa.me/34691179600 para acordar la entrega. La primera cuota parcial, matrícula y extras se gestionan en efectivo por separado. Si ya tienes una suscripción activa, contacta antes de entregar efectivo para evitar pagos duplicados.`
  if(source==='membership'&&kind==='reviewed') {
    const {data:m,error}=await db.from('academy_memberships').select('child_id,start_date,end_date,plan_snapshot,status,history_review_required,history_reviewed_at').eq('id',id).single()
    if(error||!m||!['active','pending_payment'].includes(m.status)||!m.plan_snapshot?.manual_v2) throw new Error('Manual assignment unavailable')
    const {data:child,error:childError}=await db.from('children').select('full_name').eq('id',m.child_id).single()
    if(childError||!child) throw new Error('Player unavailable')
    const {data:receipts,error:paymentError}=await db.from('payments').select('amount,status,concept_code,covered_month,due_date,manual_receipt_allocations(*)').eq('ref_id',id)
    if(paymentError) throw new Error('Payment unavailable')
    const firstDue=(receipts||[]).filter(p=>p.concept_code==='monthly').map(p=>p.due_date).sort()[0]
    const due=(receipts||[]).filter(p=>['pending','failed','overdue'].includes(p.status)&&(p.concept_code!=='monthly'||(m.plan_snapshot.frequency==='mensual'?p.covered_month===m.start_date.slice(0,7):p.due_date===firstDue))).reduce((n,p)=>n+receiptBalance(p).remaining,0)
    const p=m.plan_snapshot
    const groups=(p.groups||[]).map((g:{name:string;schedule:string;public_offer?:{day?:string;location?:string}})=>[g.public_offer?.day,g.name,g.schedule,g.public_offer?.location].filter(Boolean).join(' · ')).join('\n')
    return {welcome:true,familyAccess:p.onboarding?.access||'pending',subject:`¡Enhorabuena, ${child.full_name}! Tu plaza está aceptada`,message:`¡Bienvenidos a la familia Academy Costa Brava! ${child.full_name} ya tiene su plaza aceptada en Academia.\n\n${p.name}\n${groups}\nIncorporación: ${m.start_date}\nFin: ${m.end_date}\n${p.frequency==='mensual'?`Primera mensualidad: ${p.first_percent} % de la cuota.`:'Pago por periodo según el plan elegido.'}\n\n${m.history_review_required&&!m.history_reviewed_at?historyReviewMessage:due?academyPayment(due):'No consta un primer pago pendiente.'}\n\n${familyAccessMessage(p.onboarding?.access)}\n\nAceptar la plaza no acredita el pago.${contact}`}
  }
  if(source==='enrollment') {
    const {data:r,error}=await db.from('enrollment_requests').select('service,email,child_name,activity_name,status,academy_details,campus_details,tournament_details').eq('id',id).single()
    if(error||!r) throw new Error('Registration unavailable')
    const separateContact=!!recipient&&r.service!=='academy'&&recipient.toLowerCase()!==r.email?.toLowerCase()
    const accessText=(access?:string)=>separateContact?'El acceso al Portal Familias se gestiona con la cuenta del tutor.':familyAccessMessage(access)
    if(r.service==='tournament' && r.tournament_details) {
      const d=travelTournamentDetailsSchema.parse(r.tournament_details)
      const summary=travelTournamentSummary(d)
      if(kind==='received') return {subject:`${r.child_name}, solicitud recibida para ${d.tournament.title}`,message:`Hemos recibido la solicitud de ${r.child_name}.\n\n${summary}\n\nEl responsable de Torneos revisará la edad, el equipo y la disponibilidad y se pondrá en contacto contigo. Recibirás la aceptación por correo. Este mensaje no confirma la plaza. Todavía no hagas ninguna transferencia.${contact}`}
      if(kind!=='reviewed'||r.status!=='enrolled'||!r.tournament_details.accepted) return null
      const access=r.tournament_details.onboarding?.access||'pending'
      const paymentId=r.tournament_details.accepted.payment_id
      if(!paymentId) throw new Error('Tournament payment unavailable')
      const {data:receipt,error:paymentError}=await db.from('payments').select('amount,status,manual_receipt_allocations(*)').eq('id',paymentId).single()
      if(paymentError||!receipt) throw new Error('Tournament payment unavailable')
      const due=receiptBalance(receipt).remaining
      const payment=due?`El pago se realiza exclusivamente por transferencia bancaria.\n${await transfer(due,r.child_name,'Saldo pendiente total del torneo')}\nEste saldo se abona en las cuotas del plan elegido, no todo de una vez. Utiliza estos datos bancarios para cada transferencia e indica el nombre del jugador y la referencia. Las fechas de las cuotas se coordinan con el responsable de Torneos. No hay cargos automáticos. No repitas una transferencia que ya hayas realizado.`:'No consta un pago pendiente para esta inscripción. No repitas transferencias ya realizadas.'
      return {welcome:true,familyAccess:separateContact?undefined:access,subject:`¡Enhorabuena, ${r.child_name}! Plaza aceptada en ${d.tournament.title}`,message:`¡Bienvenidos a Academy Costa Brava! La plaza de ${r.child_name} en ${d.tournament.title} está aceptada.\n\n${summary}\n\n${payment}\n\n${accessText(access)}\n\nTu plaza ya está aceptada. Academy registrará los pagos después de comprobarlos en el banco.${contact}`}
    }
    const a=r.academy_details
    const methods = paymentChoicesText(requestedPaymentChoices(r))
    const extra = r.service === 'academy' && (requestedPaymentChoices(r).campus || requestedPaymentChoices(r).tournament) ? '\nCampus y/o Torneos: solicitud adicional pendiente de concretar; su plaza se confirmará por separado.' : ''
    const equipmentText=a?.equipment ? (a.equipment.owns ? `\nEquipación oficial: ya la tienes · no se cobra otra.${kind==='received'?' Secretaría lo comprobará al revisar la solicitud.':' Comprobado por Secretaría.'}` : `\nEquipación de entrenamiento: ${a.equipment.name} · Talla ${a.equipment.size} · Número de pie (EU): ${a.equipment.foot_size} · ${Number(a.equipment.price).toFixed(2)} € · pago único, incluido en el importe inicial. Secretaría coordinará la entrega.`) : ''
    const selection=(a?`${a.plan.name}\n${a.groups.map((g:{name:string;schedule:string;public_offer?:{day:string;location:string}|null})=>[g.name,g.public_offer?.day,g.schedule,g.public_offer?.location].filter(Boolean).join(' · ')).join('\n')}\nIncorporación: ${a.start_date}`:r.activity_name) + (methods ? `\n\nFormas de pago solicitadas:\n${methods}` : '') + extra + equipmentText
    if(kind==='received') {
      let summary=selection
      if(a?.quote) summary+=`\nPrimer mes: ${Number(a.quote.first_month||0).toFixed(2)} €\nMatrícula nuevos jugadores (pendiente de revisar): ${Number(a.quote.enrollment_fee||0).toFixed(2)} €\nPlus: ${Number(a.quote.plus||0).toFixed(2)} €\nDespués: ${a.quote.remaining?.length||0} mensualidades de ${Number(a.quote.monthly_price).toFixed(2)} €, hasta ${a.quote.season_end}.`
      if(a?.start_date&&pastIncorporation(a.start_date)) summary+=`\n\n${historyReviewMessage}`
      const c=r.campus_details
      if(c?.program_snapshot) summary+=`\n${c.program_snapshot.weeks.filter((w:{id:string})=>c.weeks.includes(w.id)).map((w:{label:string})=>w.label).join(' · ')}\n${c.schedule} · ${c.location}\nImporte previsto: ${Number(c.quoted_amount).toFixed(2)} €${c.sibling?' · Descuento por hermano pendiente de comprobación.':''}`
      return {subject:`${r.child_name}, hemos recibido tu solicitud`,message:`La solicitud de ${r.child_name} se ha guardado correctamente.\n\n${summary}\n\nEl equipo revisará disponibilidad, edad y grupo. Te comunicaremos la aceptación y los siguientes pasos por correo. Este mensaje no confirma una plaza ni acredita un pago. Todavía no realices ningún pago.${contact}`}
    }
    if(kind!=='reviewed'||r.status!=='enrolled') return null
    let payment='',detail=selection
    let action:RegistrationEmailDetails['action']
    if(a?.accepted) {
      const {data:receipts,error:paymentError}=await db.from('payments').select('amount,status,concept_code,covered_month,method,paid_at,manual_receipt_allocations(*)').eq('ref_id',a.accepted.membership_id)
      if(paymentError) throw new Error('Payment unavailable')
      const reviewedCutoff=a.admin_review?.payments?[a.start_date.slice(0,7),new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Madrid'}).slice(0,7)].sort().at(-1):a.start_date.slice(0,7)
      const first=(receipts||[]).filter(p=>['pending','failed','overdue'].includes(p.status)&&(p.concept_code!=='monthly'||p.covered_month<=reviewedCutoff))
      const due=first.reduce((n,p)=>n+receiptBalance(p).remaining,0)
      payment=due?(a.payment_choice==='cash'?academyCashInstructions(due,a.start_date):academyPayment(due)):'El primer pago no tiene importes pendientes.'
      const plusNote=Number(a.accepted.plus)===0 ? (a.admin_review?.plus_exemption_reason==='already_paid_confirmed_by_admin' ? ' (ya pagado; no se cobra de nuevo)' : a.admin_review?.plus_exemption_reason==='already_recorded' ? ' (ya registrado; no se añade de nuevo)' : '') : ''
      detail+=`\nPrimera cuota: ${Number(a.accepted.first_month).toFixed(2)} € (${a.quote.percent} %)\nMatrícula: ${Number(a.accepted.enrollment_fee).toFixed(2)} €${Number(a.accepted.enrollment_fee)===0?' (exenta)':''} · Plus anual: ${Number(a.accepted.plus).toFixed(2)} €${plusNote}\nMensualidad completa: ${Number(a.quote.monthly_price).toFixed(2)} €, hasta ${a.quote.season_end}.`
      if(a.payment_choice==='monthly_card'&&a.onboarding?.billing_initial===true) {
        payment=due?`Primer pago con tarjeta: ${due.toFixed(2)} €. Incluye el primer mes y los importes de matrícula, Plus y equipación pendientes que figuran en el desglose. Matrícula, Plus y equipación se cobran una sola vez cuando figuran en el desglose.\nEste importe se cobra al completar Stripe, aunque la incorporación sea más adelante. La primera cuota corresponde al mes ${a.start_date.slice(0,7)} y no se cobrará de nuevo al empezar.${a.quote.remaining?.[0]?.due_date?` El siguiente cobro mensual será el ${a.quote.remaining[0].due_date}.`:''}`:'El primer pago no tiene importes pendientes.'
        if(a.onboarding.billing==='ready'&&a.onboarding.billing_request_id) {
          action={label:a.quote.remaining?.length?'Pagar alta y activar mensualidades':'Pagar el importe inicial',href:`https://www.academycostabrava.com/portal/pagos/solicitud/${a.onboarding.billing_request_id}`}
          payment+=`\n\nRevisa el desglose y paga de forma segura en Stripe:\n${action.href}\n${a.quote.remaining?.length?`Después se cobrará únicamente la cuota mensual de ${Number(a.quote.monthly_price).toFixed(2)} €, en las fechas indicadas, hasta el final de temporada. Sin renovación automática.`:'Es el último mes de la temporada: no hay cargos mensuales posteriores.'}`
        } else payment+='\nAcademy está preparando tu enlace de pago y te avisará cuando esté listo.'
      } else if(a.payment_choice==='monthly_card'&&a.quote.remaining?.length) {
        if(a.onboarding?.billing==='ready'&&a.onboarding.billing_request_id) action={label:'Activar pago mensual con tarjeta',href:`https://www.academycostabrava.com/portal/pagos/solicitud/${a.onboarding.billing_request_id}`} 
        payment+=a.onboarding?.billing==='ready'&&a.onboarding.billing_request_id?`\n\nActiva tu suscripción mensual con tarjeta y olvídate de gestionar cada mensualidad:\nhttps://www.academycostabrava.com/portal/pagos/solicitud/${a.onboarding.billing_request_id}\nEl primer vencimiento será el indicado en el enlace; la suscripción terminará al acabar la temporada.`:'\n\nHas solicitado mensualidades con tarjeta. Academy te enviará el enlace de autorización cuando esté disponible. Todavía no hay ningún cobro automático activado.'
      }
      if(a.admin_review?.payments) {
        const paid=(receipts||[]).filter(p=>p.status==='paid'&&p.concept_code==='monthly')
        const future=(receipts||[]).filter(p=>['pending','failed'].includes(p.status)&&p.concept_code==='monthly'&&p.covered_month>reviewedCutoff).sort((x,y)=>x.covered_month.localeCompare(y.covered_month))
        const paidText=paid.length?`Meses ya abonados: ${paid.map(p=>`${p.covered_month}: ${Number(p.amount).toFixed(2)} €${['cash','efectivo'].includes(p.method)?' en efectivo':''}`).join(' · ')}. No se volverán a cobrar.\n`:''
        if(a.payment_choice==='cash') payment=paidText+(due?academyCashInstructions(due,a.start_date):'No hay cuotas actuales pendientes.')
        else {
          payment=paidText+(due?`Pendiente al completar Stripe: ${due.toFixed(2)} €. Solo se incluyen los conceptos pendientes; quedan fuera los meses ya abonados.`:'Sin cargo inicial. Los meses ya abonados quedan fuera de Stripe.')
          if(future.length) payment+=`\nPróximo cobro mensual: ${future[0].covered_month}-01 · ${Number(future[0].amount).toFixed(2)} €. Después, cada día 1 hasta ${a.quote.season_end}, sin renovar la temporada automáticamente.`
          if(a.onboarding?.billing==='ready'&&a.onboarding.billing_request_id) {
            action={label:due?'Revisar pendientes y activar tarjeta':'Guardar tarjeta para las próximas mensualidades',href:`https://www.academycostabrava.com/portal/pagos/solicitud/${a.onboarding.billing_request_id}`}
            payment+=`\nLa familia debe confirmar la autorización en Stripe para activar los próximos cobros.\n${action.href}`
          } else if(a.onboarding?.billing==='paid'||(!due&&!future.length)) {action=undefined;payment+='\nTodas las cuotas están abonadas; no se crea una suscripción.'}
          else {action=undefined;payment+='\nLa tarjeta todavía no está activada. Contacta con Academy para revisar el enlace.'}
        }
      }
      if(a.family_batch_id&&a.payment_choice==='monthly_card'&&a.onboarding?.billing!=='paid') { const family=await familyBillingEmail(a.family_batch_id);payment=family.message;action=family.action }
      const {data:membership,error:historyError}=await db.from('academy_memberships').select('history_review_required,history_reviewed_at').eq('id',a.accepted.membership_id).single()
      if(historyError||!membership)throw new Error('Payment history review unavailable')
      if(membership.history_review_required&&!membership.history_reviewed_at) {payment=historyReviewMessage;action=undefined}
    } else if(r.service==='campus') {
      const {data:link}=await db.from('campus_request_links').select('enrollment_id').eq('request_id',id).maybeSingle()
      if(!link) return null
      const {data:receipts,error:paymentError}=await db.from('payments').select('amount,status,manual_receipt_allocations(*)').eq('ref_id',link.enrollment_id)
      if(paymentError||!receipts?.length) throw new Error('Campus payment unavailable')
      const due=receipts.filter(p=>['pending','failed','overdue'].includes(p.status)).reduce((n,p)=>n+receiptBalance(p).remaining,0)
      payment=due?`${r.campus_details?.payment_choice === 'cash' ? 'Forma de pago elegida · Campus: efectivo. Contacta por WhatsApp https://wa.me/34691179600 para acordar la entrega. Si prefieres pagar por transferencia, también puedes utilizar estos datos bancarios:' : 'Forma de pago elegida · Campus: transferencia bancaria.'}\n\n${await transfer(due,r.child_name)}\nEfectivo y transferencia son alternativas: paga una sola vez. Si ya lo has abonado, no repitas el pago y avísanos para comprobarlo.`:'No consta un pago pendiente para esta inscripción.'
      const p=r.campus_details?.program_snapshot
      if(p) detail+=`\n${r.campus_details.schedule} · ${r.campus_details.location}\n${p.weeks.filter((w:{id:string})=>r.campus_details.weeks.includes(w.id)).map((w:{label:string})=>w.label).join('\n')}\nModalidad: ${r.campus_details.role}`
    } else return null
    return {welcome:true,familyAccess:separateContact?undefined:a?.onboarding?.access||r.campus_details?.onboarding?.access||'pending',action,subject:`¡Enhorabuena, ${r.child_name}! Tu plaza está aceptada`,message:`¡Bienvenidos a la familia Academy Costa Brava! ${r.child_name} ya tiene su plaza aceptada en ${r.service==='academy'?'Academia':r.activity_name}.\n\n${detail}\n\n${payment}\n\n${accessText(a?.onboarding?.access||r.campus_details?.onboarding?.access)}\n\nAceptar la plaza no acredita el pago.${contact}`}
  }
  if(source==='event'&&kind==='received') {
    const {data:r,error}=await db.from('event_registrations').select('details,tournaments,quoted_amount').eq('id',id).single()
    if(error||!r) throw new Error('Registration unavailable')
    const names=r.details.offer_snapshot?.events?.filter((e:{id:string})=>r.tournaments.includes(e.id)).map((e:{name:string;date:string})=>`${e.name} · ${e.date}`).join('\n')||'Torneos Academy'
    return {subject:`${r.details.child_name}, hemos recibido tu solicitud de torneos`,message:`Solicitud recibida para ${r.details.child_name}.\n\n${names}\nImporte previsto (equipación incluida cuando corresponde): ${Number(r.quoted_amount).toFixed(2)} €.\n\nAcademy revisará categoría, disponibilidad y compatibilidad de horarios. Recibirás la aceptación y las instrucciones por correo. Este mensaje no confirma la plaza. Todavía no realices ningún pago.${contact}`}
  }
  if(source==='event'&&kind==='awaiting_payment') {
    const {data:r,error}=await db.from('event_registrations').select('status,approved_amount,due_date,details,approved_tournaments').eq('id',id).single()
    if(error||!r) throw new Error('Registration unavailable')
    if(r.status!=='awaiting_payment') return null
    const names=r.details.offer_snapshot?.events?.filter((t:{id:string})=>r.approved_tournaments?.includes(t.id)).map((t:{name:string;date:string})=>`${t.name} · ${t.date}`).join('\n')||'Torneos Academy'
    return {welcome:true,subject:`${r.details.child_name}, tu solicitud de torneos está aceptada`,message:`¡Enhorabuena! Hemos validado la participación solicitada de ${r.details.child_name}.\n\n${names}\n\n${await transfer(Number(r.approved_amount),r.details.child_name)}\nPlazo: ${r.due_date}.\nTambién puedes adjuntar el justificante en https://www.academycostabrava.com/torneos/inscripcion\n\nTu plaza ya está aceptada y no necesita otra aprobación. El pago se marcará como recibido cuando comprobemos el ingreso. No repitas una transferencia ya realizada.${contact}`}
  }
  return null
}
