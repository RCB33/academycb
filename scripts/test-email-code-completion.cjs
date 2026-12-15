const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
// Exercise the actual component handlers and the persistent success screen.
// No browser, passwords, emails or Auth services are used.
let slots = [], cursor = 0, effects = [], posts = 0, navigations = 0
const hooks = {
  useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { slots[i] = typeof v === 'function' ? v(slots[i]) : v }] },
  useRef(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i] },
  useMemo(fn) { const i = cursor++; if (!(i in slots)) slots[i] = fn(); return slots[i] },
  useEffect(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((v, n) => v !== slots[i][n])) { slots[i] = deps; effects.push(fn) } },
}
global.fetch = async (_url, options) => ({ ok: true, json: async () => { if (options?.method === 'POST') { posts++; return { success: true, next: '/portal/dashboard' } } return { step: 'password', email: 'family@example.invalid' } } })
global.sessionStorage = { removeItem() {}, getItem() { return null } }
global.window = { setTimeout() { navigations++; return 1 }, clearTimeout() {}, location: { assign() { throw new Error('Mobile navigation blocked') } } }
const moduleUnderTest = { exports: {} }
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync('src/app/portal/codigo/email-code-form.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText)(moduleUnderTest, moduleUnderTest.exports, name => {
  if (name === 'react') return hooks
  if (name === '@/components/forms/use-hydrated') return { useHydrated: () => true }
  if (name === 'react/jsx-runtime') return require(name)
  if (name === '@/lib/i18n/client') return { useLocale: () => 'es', LanguageSwitcher: 'languages' }
  if (name === '@/lib/supabase/recovery-client') return { createRecoveryClient: () => ({}) }
  return new Proxy({}, { get: (_target, property) => String(property) })
})
let props = { initialType: 'recovery' }
function render() { cursor = 0; const tree = moduleUnderTest.exports.EmailCodeForm(props); for (const effect of effects.splice(0)) effect(); return tree }
function find(node, predicate) { if (!node || typeof node !== 'object') return null; if (predicate(node)) return node; for (const child of [node.props?.children].flat(Infinity)) { const found = find(child, predicate); if (found) return found } return null }
;(async () => {
  render(); await new Promise(resolve => setImmediate(resolve))
  let tree = render()
  find(tree, n => n.props?.id === 'new-password').props.onChange({ target: { value: 'Fixture-password-99' } })
  find(tree, n => n.props?.id === 'confirm-password').props.onChange({ target: { value: 'Fixture-password-99' } })
  tree = render()
  const submit = find(tree, n => n.type === 'form').props.onSubmit
  await submit({ preventDefault() {} })
  tree = render()
  assert.equal(posts, 1)
  assert(!find(tree, n => n.type === 'form'), 'Saved passwords cannot be submitted again')
  assert(find(tree, n => n.type === 'h1' && n.props.children === '¡Contraseña guardada!'))
  assert(find(tree, n => n.type === 'a' && n.props.href === '/portal/dashboard'), 'A normal navigation link remains available')
  await submit({ preventDefault() {} })
  assert.equal(posts, 1, 'A stale form handler/double tap cannot repeat the consumed verification')
  assert.equal(navigations, 0, 'Success stays visible until the user chooses to enter')
  assert(find(tree, n => n.type === 'p' && n.props.children === 'family@example.invalid'), 'Verified email is shown on the success screen')
  tree = render()
  assert(find(tree, n => n.type === 'h1' && n.props.children === '¡Contraseña guardada!'), 'Success remains visible on subsequent renders')
  assert(!slots.includes('Fixture-password-99'), 'Passwords cleared after completion')
  slots = []; posts = 0
  global.window.location = {hash:'#codigo=48273106&email=family%2Btest%40example.invalid',pathname:'/portal/codigo',search:'?type=recovery'}
  global.window.history = {replaceState(_state,_title,url){ assert.equal(url,'/portal/codigo?type=recovery');global.window.location.hash='' }}
  let verified
  global.fetch = async (_url, options) => {
    assert.equal(options?.method,'POST')
    posts++
    verified = JSON.parse(options.body)
    return {ok:true,json:async()=>({step:'password',email:verified.email})}
  }
  render(); tree=render()
  assert.equal(posts,0,'Opening the email or previewing its link must not consume the code')
  assert.equal(global.window.location.hash,'')
  assert(!find(tree,n=>n.props?.id==='email-code'),'Link already carries the code')
  assert(find(tree,n=>n.type==='p' && n.props.children==='family+test@example.invalid'))
  await find(tree,n=>n.type==='form').props.onSubmit({preventDefault(){}})
  assert.deepEqual(verified,{action:'verify',email:'family+test@example.invalid',token:'48273106',type:'recovery'})
  assert(find(render(),n=>n.props?.id==='new-password'))
  slots = []; posts = 0
  props = { initialType: 'signup' }
  global.window.location = {hash:'#codigo=48273106&email=family%2Btest%40example.invalid',pathname:'/portal/codigo',search:'?type=signup'}
  global.window.history.replaceState = () => { global.window.location.hash = '' }
  render(); await new Promise(resolve => setImmediate(resolve)); tree = render()
  assert.equal(verified.type, 'signup')
  assert.equal(posts, 1)
  assert.equal(global.window.location.hash, '')
  assert(find(tree, n => n.type === 'h1' && n.props.children === 'Correo confirmado'))
  assert(find(tree, n => n.props?.id === 'new-password'))

  slots = []; posts = 0
  props = { initialType: 'recovery', requestMode: 'first' }
  global.window.location.href = 'https://academy.example.invalid/portal/codigo?inicio=1'
  global.fetch = async (url, opts) => {
    assert.equal(url, '/api/auth/request-code')
    assert.deepEqual(JSON.parse(opts.body), {email:'family@example.invalid'})
    posts++
    return {ok:true}
  }
  render(); tree = render()
  assert(!find(tree, n => n.props?.id === 'new-password' || n.props?.id === 'email-code'))
  find(tree, n => n.props?.id === 'code-email').props.onChange({target:{value:'family@example.invalid'}})
  await find(render(), n => n.type === 'form').props.onSubmit({preventDefault(){}})
  tree = render()
  assert.equal(posts, 1)
  assert(!find(tree, n => n.props?.id === 'email-code'), 'Do not assume the provider sent a code')
  assert(find(tree, n => n.props?.children === '¿No llega el código?'))
  assert(find(tree, n => n.props?.children === 'Corregir el correo'))
  find(tree, n => n.props?.children === 'Ya tengo el código').props.onClick()
  assert(find(render(), n => n.props?.id === 'email-code'))
  console.log('PASS: saved confirmation, cleared password, blocked duplicate submission and persistent success screen with verified email and explicit portal link. Mock UI only.')
})().catch(error => { console.error(error); process.exitCode = 1 })
