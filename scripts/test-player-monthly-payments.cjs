const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
let now = '2026-12-23T12:00:00Z'
class FixtureDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])) }
}
function load(file) {
  const module = { exports: {} }
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
  new Function('Date', 'module', 'exports', 'require', output)(FixtureDate, module, module.exports, name => {
    if (name === './collect-receipt-dialog') return { CollectReceiptDialog: props => React.createElement('button', { 'data-receipt': props.paymentId, 'data-child': props.childId }, props.label) }
    if (name === './receipt-collection-history') return { ReceiptCollectionHistory: props => React.createElement('button', { 'data-history': props.paymentId }, 'Abonos / historial') }
    if (!name.startsWith('.') && !name.startsWith('@/')) return require(name)
    const base = name.startsWith('@/') ? path.resolve('src', name.slice(2)) : path.resolve(path.dirname(file), name)
    return load(base + (fs.existsSync(base + '.ts') ? '.ts' : '.tsx'))
  })
  return module.exports
}
const { PlayerMonthlyPayments } = load('src/components/admin/player-monthly-payments.tsx')
const year = 2026
const p = (month, status, amount, extra = {}) => ({ type: 'academy', concept_code: 'monthly', covered_month: `${year}-${month}`, amount, status, ...extra })
const payments = [p('09', 'paid', 75), p('10', 'pending', 75, { manual_receipt_allocations: [{ amount: 25, paid_date: `${year}-10-01`, method: 'cash', voided_at: null }] }), p('11', 'failed', 75), p('12', 'paid', 0), p('09', 'pending', 999, { type: 'campus' }), p('10', 'paid', 200, { covered_month: null })]
const html = renderToStaticMarkup(React.createElement(PlayerMonthlyPayments, { payments, onViewPayments() {} }))
assert.equal((html.match(/<article /g) || []).length, 9)
for (const month of ['septiembre', 'octubre', 'noviembre', 'diciembre', 'enero', 'febrero', 'marzo', 'abril', 'mayo']) assert.ok(html.includes(month))
assert.ok(!html.includes('junio'))
assert.ok(html.includes(`enero ${year + 1}`))
assert.ok(html.includes(`septiembre ${year}`))
assert.match(html, /Atrasos.*125,00.*octubre, noviembre/)
assert.match(html, /Mes actual · diciembre 2026.*Cuota bonificada/)
assert.match(html, /Abonado: <strong>25,00/)
assert.match(html, /Falta: 50,00/)
for (const label of ['Pagado', 'Pago parcial', 'Pendiente', 'Bonificado', 'Sin cuota creada']) assert.ok(html.includes(label))
assert.match(html, /5 meses sin cuota creada/)
assert.match(html, /1 recibo de Academia sin mes asignado/)
assert.ok(!html.includes('999'))
const empty = renderToStaticMarkup(React.createElement(PlayerMonthlyPayments, { payments: [], onViewPayments() {} }))
assert.match(empty, /9 meses sin cuota creada/)
assert.ok(!empty.includes('Falta por pagar'))
assert.ok(!empty.includes('>Pagado<'))
console.log('PASS: nine season months, year rollover, paid/partial/failed/waived/missing, exact balances, unrelated and unassigned receipts (isolated rendering; no database writes)')

const actionable = renderToStaticMarkup(React.createElement(PlayerMonthlyPayments, { childId:'child-one', onSaved:async()=>{}, payments:[
 p('09','paid',75,{id:'paid', method:'cash',paid_at:`${year}-09-02T12:00:00Z`}),
 p('10','pending',75,{id:'partial',manual_receipt_allocations:[{amount:25,paid_date:`${year}-10-02`,method:'cash',voided_at:null}]}),
 p('11','pending',75,{id:'unpaid'}),
 p('12','pending',75,{id:'stripe',stripe_invoice_id:'in_fixture'}),
 p('11','cancelled',75,{id:'cancelled'}),
 p('11','pending',75,{id:'campus',type:'campus'}),
 p('09','paid',0,{id:'waived'}),
]}))
assert.deepEqual([...actionable.matchAll(/data-receipt="([^"]+)"/g)].map(m=>m[1]),['partial','unpaid'])
assert.match(actionable,/Registrar pago de octubre/)
assert.match(actionable,/data-child="child-one"/)
assert.match(actionable,/data-history="partial"/)
assert.match(actionable,/Cobro vinculado a Stripe/)
assert.match(actionable,/Efectivo/)
assert.doesNotMatch(actionable,/Ver detalle de recibos y pagos/)
console.log('PASS: monthly actions select only the correct unpaid Academy receipts, expose partial history, show cash details and protect provider-linked/paid/cancelled months')

const render = payments => renderToStaticMarkup(React.createElement(PlayerMonthlyPayments, { payments }))
const summary = payments => render(payments).split('<article')[0]
const next = (month, status = 'pending', amount = 75, extra = {}) => p(month, status, amount, {covered_month: '2027-' + month, ...extra})
const future = ['01','02','03','04','05'].map(m => next(m))
const example = [p('12','paid',75), ...future]
const december = summary(example)
assert.match(december, /bg-emerald-50.*Mes actual · diciembre 2026.*Al corriente.*Abonado · 75,00/)
assert.match(december, /Atrasos.*0,00.*Sin atrasos registrados/)
assert.match(december, /bg-blue-50.*Cuotas futuras.*375,00.*enero, febrero, marzo, abril, mayo/)
assert.doesNotMatch(render(example), /bg-rose-|Falta por pagar|Pendiente de pago/)
assert.equal((render(example).match(/>Cuota futura</g) || []).length,5)
const partial = {manual_receipt_allocations:[{amount:25.45,paid_date:'2026-12-03',method:'cash',voided_at:null}]}
const split = summary([p('11','pending',75,partial),p('12','failed',80),next('01','pending',75,partial),next('02','paid'),next('03','cancelled'),next('04','refunded')])
assert.match(split, /bg-rose-50.*Pendiente de pago.*Por pagar · 80,00/)
assert.match(split, /Atrasos.*49,55.*noviembre/)
assert.match(split, /Cuotas futuras.*49,55.*enero/)
assert.match(summary([p('12','pending',75,partial)]), /bg-amber-50.*Pago parcial.*Abonado 25,45.*Saldo 49,55/)
assert.match(summary([p('12','paid',25),p('12','pending',50)]), /Pago parcial.*Abonado 25,00.*Saldo 50,00/)
assert.match(summary([]), /Mes actual · diciembre 2026.*Sin cuota creada/)
now = '2026-12-31T23:01:00Z'
assert.match(summary([p('12','pending',30),...future]), /Mes actual · enero 2027.*Por pagar · 75,00.*Atrasos.*30,00.*Cuotas futuras.*300,00/)
now = '2027-06-01T10:00:00Z'
assert.doesNotMatch(summary(example), /Mes actual|Al corriente/)
assert.match(summary(example), /Atrasos.*375,00/)
console.log('PASS: Madrid month, split balances, future installments, no false arrears, missing, waived, partial, prepayments, rollover and off-season')
now='2026-12-23T12:00:00Z'
const underReview=renderToStaticMarkup(React.createElement(PlayerMonthlyPayments,{childId:'child-one',onSaved:async()=>{},payments:[p('12','pending',75,{id:'report',reported:true})]}))
assert.match(underReview,/Pago comunicado/)
assert.doesNotMatch(underReview,/data-receipt="report"|Al corriente/)
