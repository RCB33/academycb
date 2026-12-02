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
const receipt = (id, child_id = 'player', type = 'academy') => ({ id, child_id, type, status: 'pending', remaining: 50, paid: 25, amount: 75, description: 'Diciembre', updated_at: '2026-12-02T00:00:00+00:00' })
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
  assert.ok(nodes(tree).some(n => n.props?.placeholder === 'Nombre del jugador o mensualidad'))
  console.log('PASS: selected month/player only, remaining balance, explicit date, cash-only, partial amount synchronisation, stable retries, refresh, stale receipt guard, existing multi-receipt mode. Mocked actions; no writes.')
})().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => { global.FormData = nativeFormData })
