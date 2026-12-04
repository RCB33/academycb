const fs = require('node:fs'), assert = require('node:assert/strict'), ts = require('typescript')
// Exercise the real component handlers with isolated hook state and mocked actions.
// No browser, network, card or database writes.
let states = [], cursor = 0, calls = [], refreshed = 0, rows = []
let response = { success: true }
const component = { exports: {} }
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync('src/components/admin/collect-receipt-dialog.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText)(component, component.exports, name => {
  if (name === 'react') return { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value }] } }
  if (name === '@/app/actions/finance') return { getReceiptsToCollect: async () => rows, collectManualBatch: async input => { calls.push(input); return response } }
  if (name === '@/components/ui/button') return { Button: 'button' }
  if (name === '@/components/ui/input') return { Input: 'input' }
  if (name === '@/components/ui/dialog') return { Dialog: 'dialog', DialogContent: 'section', DialogTitle: 'h2', DialogDescription: 'p' }
  if (name === 'sonner') return { toast: { success() {}, error() {} } }
  return require(name)
})
const props = { childId: 'player', paymentId: 'december', cashOnly: true, singleReceipt: true, label: 'Registrar pago de diciembre', onSaved: async () => { refreshed++ } }
function render(extra = {}) { cursor = 0; return component.exports.CollectReceiptDialog({ ...props, ...extra }) }
function nodes(node) { if (!node || typeof node !== 'object') return []; return [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)] }
function get(tree, predicate) { const match = nodes(tree).find(predicate); assert.ok(match, 'Expected UI control'); return match }
const receipt = (id, child_id = 'player', type = 'academy') => ({ id, child_id, childName:'Alumno de prueba', type, status: 'pending', remaining: 50, paid: 25, amount: 75, description: 'Diciembre', updated_at: '2026-12-02T00:00:00+00:00' })
const nativeFormData = global.FormData
;(async () => {
  rows = [receipt('december'), receipt('january'), receipt('other-child', 'someone-else'), receipt('campus', 'player', 'campus')]
  await get(render(), n => n.type === 'button').props.onClick()
  let tree = render()
  assert.equal(get(tree, n => n.type === 'dialog').props.open, true)
  assert.equal(nodes(tree).filter(n => n.type === 'input' && n.props.type === 'number').length, 1, 'Only one amount field for this month')
  const amount = get(tree, n => n.type === 'input' && n.props.type === 'number')
  assert.equal(amount.props.value, '50', 'Only outstanding balance, not original 75')
  assert.equal(amount.props.max, 50)
  assert.equal(get(tree, n => n.props?.name === 'date').props.defaultValue, '', 'Historical payment date must be entered explicitly')
  assert.deepEqual(nodes(tree).filter(n => n.type === 'option').map(n => n.props.value), ['cash'])
  assert.equal(nodes(tree).some(n => n.props?.placeholder === 'Nombre del jugador o mensualidad'), false)
  amount.props.onChange({ target: { value: '20' } })
  tree = render()
  assert.equal(get(tree, n => n.props?.type === 'submit').props.disabled, false, 'Single amount also updates batch total')
  global.FormData = class { get(key) { return { date: '2026-12-01', method: 'cash', note: 'Recibido anteriormente' }[key] } }
  response = { success: false, error: 'Recibo cambiado' }
  await get(tree, n => n.type === 'form').props.onSubmit({ preventDefault() {}, currentTarget: {} })
  assert.equal(get(render(), n => n.type === 'dialog').props.open, true, 'Keep entered data on server rejection')
  assert.equal(refreshed, 0)
  response = { success: true }
  await get(render(), n => n.type === 'form').props.onSubmit({ preventDefault() {}, currentTarget: {} })
  assert.equal(calls[0].requestId, calls[1].requestId, 'Retries preserve idempotency key')
  assert.deepEqual(calls[1].lines, [{ id: 'december', amount: 20, version: rows[0].updated_at }])
  assert.equal(calls[1].total, 20)
  assert.equal(calls[1].date, '2026-12-01')
  assert.equal(calls[1].method, 'cash')
  assert.equal(refreshed, 1)
  assert.equal(get(render(), n => n.type === 'dialog').props.open, false)
  // When a stale receipt disappears, do not offer another month's debt instead.
  states = []; rows = [receipt('january')]
  await get(render(), n => n.type === 'button').props.onClick()
  tree = render()
  assert.equal(get(tree, n => n.props?.type === 'submit').props.disabled, true)
  assert.equal(nodes(tree).some(n => n.type === 'input' && n.props.type === 'number'), false)
  assert.ok(get(tree, n => n.props?.role === 'status').props.children.includes('ya no está disponible'))
  // Existing general multi-receipt mode remains available.
  states = []
  await get(render({singleReceipt:false}), n => n.type === 'button').props.onClick()
  tree = render({singleReceipt:false})
  assert.ok(nodes(tree).some(n => n.props?.['aria-label'] === 'Conceptos pendientes del alumno'))
  assert.equal(nodes(tree).some(n => n.props?.placeholder === 'Escribe su nombre'), false, 'Player profile already fixes the pupil')
  // General Finance: pick one pupil before seeing their receipts.
  const general = { singleReceipt:false, childId:undefined, paymentId:undefined, cashOnly:false }
  const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node) : [node?.props?.children].flat(Infinity).map(text).join(' ')
  const button = (tree, label) => get(tree, n => n.type === 'button' && text(n).includes(label))
  const concept = (tree, label) => get(tree, n => n.type === 'label' && text(n).includes(label))
  const checkbox = label => get(label, n => n.type === 'input' && n.props.type === 'checkbox')
  states = []; calls = []
  rows = [
    {...receipt('december'), childName:'Álvaro Uno',concept_code:'monthly',covered_month:'2026-12'},
    {...receipt('january'),childName:'Álvaro Uno',description:'Enero',concept_code:'monthly',covered_month:'2027-01',remaining:75,paid:0},
    {...receipt('second','second'),childName:'Bea Dos',description:'Plan Plus',concept_code:'plus'},
    {...receipt('zero'),childName:'Álvaro Uno',remaining:0},
  ]
  await get(render(general), n => n.type === 'button').props.onClick()
  tree = render(general)
  assert.ok(text(tree).includes('1. Elige al alumno'))
  assert.ok(!text(tree).includes('Academia · diciembre'), 'Do not mix all pupils’ debts before selection')
  assert.equal(nodes(tree).filter(n => n.type === 'input' && n.props.type === 'number').length, 0)
  get(tree,n=>n.props?.placeholder==='Escribe su nombre').props.onChange({target:{value:'alvaro'}})
  tree = render(general)
  assert.ok(text(tree).includes('Álvaro Uno'))
  assert.ok(!text(tree).includes('Bea Dos'), 'Search filters pupils, including accents')
  button(tree,'Álvaro Uno').props.onClick()
  tree = render(general)
  assert.ok(text(tree).includes('Academia · diciembre de 2026'))
  assert.ok(text(tree).includes('Academia · enero de 2027'))
  assert.ok(!text(tree).includes('Plan Plus'))
  checkbox(concept(tree,'diciembre de 2026')).props.onChange({target:{checked:true}})
  tree = render(general)
  checkbox(concept(tree,'enero de 2027')).props.onChange({target:{checked:true}})
  tree = render(general)
  assert.ok(text(tree).includes('125,00'), 'Total automatically adds selected balances')
  get(tree,n=>n.type==='input'&&n.props.type==='number'&&n.props.value==='50').props.onChange({target:{value:'20'}})
  tree = render(general)
  assert.ok(text(tree).includes('95,00'), 'Partial amount automatically changes total')
  await get(tree,n=>n.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}})
  assert.deepEqual(calls[0].lines.map(line=>[line.id,line.amount]),[['december',20],['january',75]])
  assert.equal(calls[0].total,95)
  // Reopen; switching pupil clears selection, adding a sibling is deliberate.
  await get(render(general),n=>n.type==='button').props.onClick()
  button(render(general),'Álvaro Uno').props.onClick()
  checkbox(concept(render(general),'diciembre de 2026')).props.onChange({target:{checked:true}})
  button(render(general),'Cambiar alumno').props.onClick()
  button(render(general),'Bea Dos').props.onClick()
  assert.equal(nodes(render(general)).filter(n=>n.type==='input'&&n.props.type==='number').length,0)
  checkbox(concept(render(general),'Plan Plus')).props.onChange({target:{checked:true}})
  button(render(general),'Añadir hermano').props.onClick()
  button(render(general),'Álvaro Uno').props.onClick()
  checkbox(concept(render(general),'diciembre de 2026')).props.onChange({target:{checked:true}})
  tree=render(general)
  assert.equal(nodes(tree).filter(n=>n.type==='input'&&n.props.type==='number').length,2)
  assert.ok(text(tree).includes('100,00'))
  const quick = { cashOnly:false, label:'Campus', statusButton:{ label:'Pendiente', color:'bg-amber-100' } }
  for (const [amount, method, expectedMethod] of [[99,'efectivo','cash'],[50,'transferencia','transfer']]) {
    states = []; calls = []
    rows = [{ ...receipt('december','player','campus'), amount:99, remaining:99, paid:0, method }, receipt('another')]
    await button(render(quick), 'Pendiente').props.onClick()
    tree = render(quick)
    assert.equal(calls.length, 0)
    assert.equal(get(tree,n=>n.props?.name==='method').props.defaultValue, expectedMethod)
    assert.equal(get(tree,n=>n.props?.name==='date').props.defaultValue, new Date().toLocaleDateString('en-CA'))
    assert.equal(nodes(tree).filter(n=>n.type==='input'&&n.props.type==='checkbox').length,0)
    get(tree,n=>n.type==='input'&&n.props.type==='number').props.onChange({target:{value:String(amount)}})
    tree = render(quick)
    assert.ok(text(button(tree,'Confirmar cobro de')).includes(amount+',00'))
    assert.ok(text(tree).includes((99-amount)+',00'))
    global.FormData = class { get(key) { return {date:'2026-12-03',method:expectedMethod}[key] } }
    await get(tree,n=>n.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}})
    assert.deepEqual(calls[0].lines,[{id:'december',amount,version:rows[0].updated_at}])
    assert.equal(calls[0].method,expectedMethod)
  }
  states = []; rows = [{ ...receipt('december'),method:'stripe' }]
  await button(render(quick),'Pendiente').props.onClick()
  assert.equal(get(render(quick),n=>n.props?.type==='submit').props.disabled,true)
  console.log('PASS: quick collection confirms only the selected balance, supports full/partial, defaults date and method and blocks a Stripe receipt.')
  console.log('PASS: pupil-first Finance flow, accent-insensitive search, precise month labels, no mixed pupils, automatic totals, partial payments, safe pupil switching and explicit sibling split. Mocked actions; no writes.')
  console.log('PASS: selected month/player only, remaining balance, explicit date, cash-only, partial amount synchronisation, stable retries, refresh, stale receipt guard, existing multi-receipt mode. Mocked actions; no writes.')
})().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => { global.FormData = nativeFormData })
