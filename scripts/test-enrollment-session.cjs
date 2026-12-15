const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const { NextRequest } = require('next/server')
const origin = 'https://academy.example.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-fixture-only'
let user = null, sessionId = 'session-1'
const auth = {
    getUser: async () => ({ data: { user } }),
    getClaims: async () => ({ data: { claims: { sub: user.id, session_id: sessionId } } }),
}
function load(file) {
    const mod = { exports: {} }
    const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    new Function('module', 'exports', 'require', result.outputText)(mod, mod.exports, name =>
        name === '@/lib/supabase/server' ? { createClient: async () => ({ auth }) } : require(name))
    return mod.exports
}
// A checkbox's value is the submitted string. Its checked flag is the
// separate state we must preserve when a family resumes the form.
function checkEquipment() {
    const draft = { initial: { fields: {} }, write(section, name, value) { this.initial[section][name] = value } }
    const hooks = { createContext: value => value === null ? draft : value, useContext: context => context }
    const mod = { exports: {} }
    const { outputText } = ts.transpileModule(fs.readFileSync('src/components/forms/form-draft.tsx', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    })
    new Function('module', 'exports', 'require', outputText)(mod, mod.exports, name =>
        name === 'react' ? hooks : name === 'react/jsx-runtime' ? require(name) : {})
    const field = { type: 'checkbox', name: 'player_0_equipment_ack', value: 'yes' }
    const render = () => mod.exports.DraftInput(field).props
    for (const checked of [true, false]) {
        render().onChange({ target: { checked, value: 'yes' } })
        assert.equal(render().defaultChecked, checked)
        assert.equal(render().value, 'yes')
    }
}
checkEquipment()
const route = load('src/app/api/enrollment/session/route.ts')
const { openSharedDraft } = load('src/components/forms/shared-draft.ts')
const cookies = new Map()
const values = {}
Object.defineProperty(global, 'localStorage', { value: {
    getItem: name => values[name] ?? null,
    setItem: (name, value) => { values[name] = value },
    removeItem: name => { delete values[name] },
}})
global.fetch = async (path, options) => {
    assert.equal(path, '/api/enrollment/session')
    const request = new NextRequest(origin + path, { ...options, headers: { ...options.headers, origin } })
    for (const [name, value] of cookies) request.cookies.set(name, value)
    const response = await route.POST(request)
    for (const { name, value } of response.cookies.getAll()) {
        if (value) cookies.set(name, value)
        else cookies.delete(name)
    }
    return response
}
const email = 'family@example.invalid'
const bind = () => fetch('/api/enrollment/session', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'bind', email }),
})
;(async () => {
    const raw = JSON.stringify({ fields: { ':email': email, ':child_name': 'Test player' } })
    assert.equal((await (await route.GET()).json()).verified, false)
    const guest = await openSharedDraft('combined', null)
    await guest.write(raw)
    const secondTab = await openSharedDraft('combined', null)
    assert.equal(await secondTab.read(), raw)
    assert(!JSON.stringify(values).includes('Test player'))
    assert(!JSON.stringify(values).includes(email))
    assert.equal(await (await openSharedDraft('campus:fixture', null)).read(), null)
    await bind()
    user = { id: 'fixture', email, email_confirmed_at: '2026-12-01' }
    assert.equal((await (await route.GET()).json()).verified, true)
    assert.equal(await openSharedDraft('combined', 'other@example.invalid'), null)
    const open = () => fetch('/api/enrollment/session', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'open', scope: 'combined', owner: email }),
    })
    // Simulate a lost response just as the browser changes sessions.
    assert((await (await open()).json()).previousKey)
    const member = await openSharedDraft('combined', email)
    assert.equal(await member.read(), raw)
    assert(!await secondTab.stillCurrent())
    await assert.rejects(secondTab.write(raw))
    sessionId = 'session-2'
    assert.equal((await (await open()).json()).previousKey, undefined)
    assert(!await member.stillCurrent())
    assert.equal(await (await openSharedDraft('combined', email)).read(), null)
    user = null
    const anotherGuest = await openSharedDraft('combined', null)
    assert.equal(await anotherGuest.read(), null)
    await anotherGuest.write(raw)
    await bind()
    user = { id: 'second', email: 'different@example.invalid', email_confirmed_at: '2026-12-01' }
    assert.equal(await (await openSharedDraft('combined', user.email)).read(), null)
    const foreign = await route.POST(new NextRequest(origin + '/api/enrollment/session', {
        method: 'POST', headers: { origin: 'https://other.invalid' },
    }))
    assert.equal(foreign.status, 403)
    console.log('PASS equipment checkbox, encrypted tab recovery, verified handoff, stale tabs, different sessions, address mismatch and origin checks. No external traffic.')
})().catch(error => { console.error(error); process.exitCode = 1 })
