const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')
let rows = {}
const db = { from(table) { const q = { select() { return q }, eq() { return q }, single() { return Promise.resolve({ data: rows[table], error: null }) }, maybeSingle() { return q.single() }, then(resolve, reject) { return q.single().then(resolve, reject) } }; return q } }
function load(file) {
  const m = { exports: {} }
  new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(m, m.exports, name => {
    if (name === '@/lib/travel-tournament' || name === '@/lib/tournament-pricing') return load('src/lib/' + name.split('/').pop() + '.ts')
    if (name === '@/lib/enrollment-payment') return load('src/lib/enrollment-payment.ts')
    if(name === '@/lib/family-billing') return {prepareFamilyBilling:async()=>{throw Error('Unexpected family billing in individual fixture')},familyBillingEmail:async()=>{throw Error('Unexpected family email in individual fixture')}}
    if (name === '@/lib/enrollment-history') return load('src/lib/enrollment-history.ts')
    if (name === 'server-only') return {}
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => db }
    if (name === '@/lib/receipt-balance') return load('src/lib/receipt-balance.ts')
    if (name === '@/lib/academy-cash-instructions') return load('src/lib/academy-cash-instructions.ts')
    return require(name)
  })
  return m.exports
}
;(async () => {
  const { registrationEmailDetails: details, familyAccessMessage } = load('src/lib/registration-email-details.ts')
  const a = { plan: { name: 'Una sesión' }, groups: [{ name: 'Benjamines', schedule: '17:30–19:00', public_offer: { day: 'Martes', location: 'Campo' } }], start_date: '2027-01-16', quote: { percent: 50, monthly_price: 75, season_end: '2027-05-31', remaining: [1, 2, 3, 4] }, accepted: { membership_id: 'membership', first_month: 37.5, enrollment_fee: 30, plus: 0 }, payment_choice: 'monthly_card' }
  rows = { academy_memberships: {history_review_required:false}, enrollment_requests: { service: 'academy', child_name: 'Jugador de prueba', status: 'enrolled', academy_details: a }, event_campaign_settings: { iban: 'MOCK-ONLY', bank_holder: 'Academy' }, payments: [
    { amount: 37.5, status: 'pending', concept_code: 'monthly', covered_month: '2027-01', manual_receipt_allocations: [{ amount: 10, voided_at: null }] },
    { amount: 30, status: 'overdue', concept_code: 'enrollment' },
    { amount: 75, status: 'pending', concept_code: 'monthly', covered_month: '2027-02' },
    { amount: 50, status: 'cancelled', concept_code: 'plus' },
  ] }
  let result = await details('enrollment', 'test-request', 'received')
  assert.match(result.message, /Todavía no realices ningún pago/)
  assert.equal(result.welcome, undefined, 'Received requests are not welcomed as accepted')
  assert.doesNotMatch(result.message, /MOCK-ONLY/)
  result = await details('enrollment', 'test-request', 'reviewed')
  assert.equal(result.welcome, true)
  assert.match(result.message, /Importe inicial pendiente: 57\.50 €/)
  assert.match(result.message, /Primera cuota: 37\.50 € \(50 %\)/)
  assert.match(result.message, /Todavía no hay ningún cobro automático activado/)
  assert.doesNotMatch(result.message, /solicitud\/test-request/)
  a.onboarding = { billing: 'ready', billing_request_id: 'billing-test' }
  result=await details('enrollment', 'test-request', 'reviewed');assert.match(result.message,/solicitud\/billing-test/);assert.equal(result.action.label,'Activar pago mensual con tarjeta');assert.match(result.action.href,/solicitud\/billing-test$/);assert.doesNotMatch(result.message,/IBAN|transferencia/i)
  a.onboarding.billing_initial=true
  result=await details('enrollment','test-request','reviewed');assert.equal(result.action.label,'Pagar alta y activar mensualidades');assert.match(result.message,/Primer pago con tarjeta: 57\.50/);assert.match(result.message,/una sola vez/);assert.doesNotMatch(result.message,/efectivo por separado/)
  assert.match(result.message,/se cobra al completar Stripe/)
  rows.academy_memberships={history_review_required:true,history_reviewed_at:null}
  result=await details('enrollment','test-request','reviewed');assert.match(result.message,/No repitas ningún pago/);assert.equal(result.action,undefined);assert.doesNotMatch(result.message,/Primer pago con tarjeta|se cobra al completar Stripe/)
  a.payment_choice='cash';result=await details('enrollment','test-request','reviewed');assert.match(result.message,/Secretaría revisará/);assert.doesNotMatch(result.message,/Importe inicial pendiente/)
  rows.academy_memberships={history_review_required:false};a.payment_choice='monthly_card'
  const original = { start_date:a.start_date, quote:a.quote, accepted:a.accepted, payments:rows.payments }
  a.start_date='2026-12-01';a.quote={...a.quote,percent:100,remaining:[{due_date:'2027-01-01'}]};a.accepted={...a.accepted,first_month:75,enrollment_fee:0}
  rows.payments=[{amount:75,status:'pending',concept_code:'monthly',covered_month:'2026-12'},{amount:75,status:'pending',concept_code:'monthly',covered_month:'2027-01'}]
  result=await details('enrollment','test-request','reviewed')
  assert.match(result.message,/Incorporación: 2026-12-01/);assert.match(result.message,/Primera cuota: 75.00 € \(100 %\)/);assert.match(result.message,/Matrícula: 0.00 € \(exenta\)/)
  assert.match(result.message,/Primer pago con tarjeta: 75.00/);assert.match(result.message,/no se cobrará de nuevo al empezar/);assert.match(result.message,/siguiente cobro mensual será el 2027-01-01/)
  a.accepted.plus=0;a.admin_review={plus_exemption_reason:'already_paid_confirmed_by_admin'}
  result=await details('enrollment','test-request','reviewed');assert.match(result.message,/Plus anual: 0.00 € \(ya pagado; no se cobra de nuevo\)/);assert.match(result.message,/Primer pago con tarjeta: 75.00/)
  a.admin_review.payments={history_reviewed:true}
  rows.payments[0].status='paid';rows.payments[0].method='cash'
  rows.academy_memberships={history_review_required:true,history_reviewed_at:'2026-12-02'}
  result=await details('enrollment','test-request','reviewed')
  assert.match(result.message,/2026-12: 75.00 € en efectivo/)
  assert.match(result.message,/Sin cargo inicial/)
  assert.match(result.message,/Próximo cobro mensual: 2027-01-01/)
  assert.equal(result.action.label,'Guardar tarjeta para las próximas mensualidades')
  assert.doesNotMatch(result.message,/Primer pago con tarjeta: 75.00|Secretaría revisará/)
  rows.payments[0].status='pending';rows.payments[0].method=null
  rows.academy_memberships={history_review_required:false}
  delete a.admin_review
  a.start_date=original.start_date;a.quote=original.quote;a.accepted=original.accepted;rows.payments=original.payments
  // Cash: include only the chosen annual Plus, preserve partial payments and
  // never send card activation or transfer instructions to a cash family.
  a.payment_choice='cash';a.start_date='2027-02-01';a.accepted={...a.accepted,first_month:75,enrollment_fee:30,plus:0}
  rows.payments=[{amount:75,status:'pending',concept_code:'monthly',covered_month:'2027-02'},{amount:30,status:'pending',concept_code:'registration'},{amount:75,status:'pending',concept_code:'monthly',covered_month:'2027-03'}]
  result=await details('enrollment','test-request','reviewed')
  assert.match(result.message,/Trae 105,00\s€ el primer día de entrenamiento/);assert.match(result.message,/1 de febrero de 2027/);assert.match(result.message,/equipo confirme la entrega/);assert.equal(result.action,undefined)
  assert.doesNotMatch(result.message,/IBAN|transferencia|Activa tu suscripción|paga de forma segura en Stripe/)
  a.quote={...a.quote,percent:100,remaining:[{due_date:'2027-03-01'}]}
  a.accepted.enrollment_fee=0;rows.payments=rows.payments.filter(p=>p.concept_code!=='registration')
  result=await details('enrollment','test-request','reviewed')
  assert.match(result.message,/Incorporación: 2027-02-01/);assert.match(result.message,/Primera cuota: 75.00 € \(100 %\)/)
  assert.match(result.message,/Matrícula: 0.00 € \(exenta\)/);assert.match(result.message,/Trae 75,00\s€ el primer día de entrenamiento/)
  assert.doesNotMatch(result.message,/IBAN|transferencia|paga de forma segura en Stripe/)
  a.accepted.enrollment_fee=30;rows.payments.splice(1,0,{amount:30,status:'pending',concept_code:'registration'})
  a.accepted.plus=50;rows.payments.push({amount:50,status:'pending',concept_code:'plus'})
  result=await details('enrollment','test-request','reviewed');assert.match(result.message,/Trae 155,00\s€/);assert.match(result.message,/Plus anual: 50.00/)
  rows.payments[0].manual_receipt_allocations=[{amount:20,voided_at:null}]
  result=await details('enrollment','test-request','reviewed');assert.match(result.message,/Trae 135,00\s€/)
  rows.payments.forEach(p=>p.status='paid')
  result=await details('enrollment','test-request','reviewed');assert.doesNotMatch(result.message,/Trae/)
  a.payment_choice='monthly_card';a.start_date=original.start_date;a.quote=original.quote;a.accepted=original.accepted;rows.payments=original.payments
  const remaining=a.quote.remaining;a.quote.remaining=[]
  result=await details('enrollment','test-request','reviewed');assert.equal(result.action.label,'Pagar el importe inicial');assert.match(result.message,/no hay cargos mensuales posteriores/);a.quote.remaining=remaining
  rows.payments.forEach(p => p.status = 'paid')
  assert.match((await details('enrollment', 'test-request', 'reviewed')).message, /primer pago no tiene importes pendientes/)
  a.equipment={name:'Uniforme Academy',price:65,size:'S',foot_size:'34.5',owns:false,acknowledged:true}
  rows.payments.push({amount:65,status:'pending',concept_code:'kit'})
  result=await details('enrollment','test-request','reviewed');assert.match(result.message,/Talla S · Número de pie \(EU\): 34.5 · 65.00/);assert.match(result.message,/Primer pago con tarjeta: 65.00/)
  result=await details('enrollment','test-request','received');assert.match(result.message,/Talla S · Número de pie/)
  a.equipment={...a.equipment,price:0,owns:true,size:'',foot_size:''};rows.payments=rows.payments.filter(p=>p.concept_code!=='kit')
  result=await details('enrollment','test-request','received');assert.match(result.message,/ya la tienes · no se cobra otra/);assert.match(result.message,/Secretaría lo comprobará/)
  result=await details('enrollment','test-request','reviewed');assert.match(result.message,/Comprobado por Secretaría/);assert.doesNotMatch(result.message,/Primer pago con tarjeta: 65/)
  delete a.equipment
  rows.enrollment_requests.status = 'rejected'
  assert.equal(await details('enrollment', 'test-request', 'reviewed'), null)
  rows.enrollment_requests = { service: 'campus', child_name: 'Jugador de prueba', status: 'enrolled', activity_name: 'Campus Navidad' }
  rows.campus_request_links = { enrollment_id: 'campus-test' }
  rows.payments = [{ amount: 197, status: 'pending', manual_receipt_allocations: [{ amount: 100, voided_at: null }] }]
  assert.match((await details('enrollment', 'test-request', 'reviewed')).message, /Importe pendiente: 97\.00 €/)
  rows.enrollment_requests.email='titular@example.invalid'
  const alternate=await details('enrollment','test-request','reviewed','actividad@example.invalid')
  assert.equal(alternate.familyAccess,undefined)
  assert.match(alternate.message,/cuenta del tutor/)
  assert.doesNotMatch(alternate.message,/código de bienvenida|este mismo email/)
  rows.enrollment_requests.campus_details = { payment_choice:'cash' }
  result = await details('enrollment','test-request','reviewed')
  assert.match(result.message,/Campus: efectivo/)
  assert.match(result.message,/97\.00 €/)
  assert.match(result.message,/Titular: Academy/);assert.match(result.message,/IBAN: MOCK-ONLY/);assert.match(result.message,/Concepto: Jugador de prueba/);assert.match(result.message,/paga una sola vez/);assert.match(result.message,/Si prefieres pagar por transferencia/);assert.doesNotMatch(result.message,/Stripe|tarjeta/)
  rows.enrollment_requests = { service:'academy',child_name:'QA',activity_name:'Academia + Campus + Torneos',status:'new',academy_details:{...a,requested_payments:{academy:'monthly_card',campus:'cash',tournament:'transfer'}} }
  result = await details('enrollment','test-request','received')
  assert.match(result.message,/Academia: Tarjeta con Stripe/)
  assert.match(result.message,/Campus: Efectivo/)
  assert.match(result.message,/Torneos: Transferencia bancaria/)
  assert.match(result.message,/plaza se confirmará por separado/)
  assert.doesNotMatch(result.message,/IBAN|MOCK-ONLY/)
  assert.match(familyAccessMessage('invited'), /correo separado/)
  assert.match(familyAccessMessage('existing'), /contraseña habituales/)
  assert.doesNotMatch(familyAccessMessage(), /hemos enviado/)
  rows.academy_memberships={child_id:'qa',start_date:'2027-01-23',end_date:'2027-05-31',status:'active',plan_snapshot:{manual_v2:true,name:'Dos sesiones',first_percent:25,frequency:'mensual',groups:[{name:'Domingo',schedule:'15:00–16:30',public_offer:{day:'Domingo'}}],onboarding:{access:'invited'}}}
  rows.children={full_name:'Jugador QA'}
  rows.payments=[{amount:35,status:'pending',concept_code:'monthly',covered_month:'2027-01'},{amount:30,status:'pending',concept_code:'registration'},{amount:140,status:'pending',concept_code:'monthly',covered_month:'2027-02'}]
  result=await details('membership','qa','reviewed')
  assert.equal(result.welcome,true)
  assert.match(result.message,/Importe inicial pendiente: 65\.00 €/)
  assert.match(result.message,/25 %/)
  assert.match(result.message,/Domingo/)
  assert.match(result.message,/correo separado/)
  assert.match(result.message,/efectivo/);assert.doesNotMatch(result.message,/IBAN|transferencia/i)
  rows.event_registrations = {status:'awaiting_payment',approved_amount:195,due_date:'2026-12-10',approved_tournaments:['231'],details:{child_name:'QA Event',offer_snapshot:{events:[{id:'231',name:'QA Cup',date:'2026-12-27'}]}}}
  result=await details('event','qa-event','awaiting_payment')
  assert.match(result.message,/195.00/);assert.match(result.message,/no necesita otra aprobación/);assert.doesNotMatch(result.message,/220.00/)
  const travel={version:'travel-2027-v1',offer_version:'a'.repeat(64),tournament:{id:'11111111-1111-4111-8111-111111111111',title:'QA Travel Cup',start_date:'2027-07-05',end_date:'2027-07-11',accommodation:'QA Hotel',flight_excluded:false},payment_choice:'transfer',plan_choice:'two',installments_cents:[10000,10000],total_cents:20000,club:'QA Club',position:'field',image_consent:true,accepted:{payment_id:'qa-receipt'}}
  rows.enrollment_requests={service:'tournament',child_name:'QA Travel',activity_name:'QA Travel Cup',status:'enrolled',tournament_details:travel}
  rows.payments={amount:200,status:'pending',manual_receipt_allocations:[{amount:50,voided_at:null}]}
  result=await details('enrollment','qa-travel','reviewed')
  assert.match(result.message,/Saldo pendiente total del torneo: 150.00/);assert.match(result.message,/IBAN: MOCK-ONLY/);assert.match(result.message,/Titular: Academy/);assert.match(result.message,/Concepto: QA Travel/);assert.match(result.message,/wa.me\/34691179600/)
  assert.match(result.message,/no todo de una vez/);assert.doesNotMatch(result.message,/Espera esas instrucciones|Stripe|tarjeta|efectivo/)
  const received=await details('enrollment','qa-travel','received');assert.doesNotMatch(received.message,/MOCK-ONLY/)
  rows.payments={amount:200,status:'paid'};result=await details('enrollment','qa-travel','reviewed');assert.match(result.message,/No consta un pago pendiente/);assert.doesNotMatch(result.message,/IBAN/)
  rows.payments={amount:200,status:'pending'};travel.plan_choice='monthly';travel.installments_cents=[5000,5000,5000,5000]
  result=await details('enrollment','qa-travel','reviewed');assert.match(result.message,/200.00/);assert.match(result.message,/Mensualidades/);assert.match(result.message,/IBAN: MOCK-ONLY/)
  rows.event_campaign_settings.bank_holder='';await assert.rejects(()=>details('enrollment','qa-travel','reviewed'),/Payment instructions unavailable/);rows.event_campaign_settings.bank_holder='Academy'
  rows.event_registrations = { status: 'paid' }
  assert.equal(await details('event', 'test-request', 'awaiting_payment'), null)
  console.log('PASS: personalized acceptance, partial/overdue balances, future installments excluded, card activation honest, stale notices guarded. No emails or network.')
})().catch(e => { console.error(e); process.exitCode = 1 })
