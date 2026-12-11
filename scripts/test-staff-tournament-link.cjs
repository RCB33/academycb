const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const guardianId = '12345678-1234-4234-8234-123456789012'
const email = 'family@example.invalid'
const guardian = { user_id: null, email }
const account = { email }
let adminAllowed = true
let matches = [{ id: guardianId }]
const sent = []
const query = {
    select() { return this }, eq() { return this },
    async single() { return { data: guardian } },
    async ilike() { return { data: matches } },
}
const action = { exports: {} }
const compiled = ts.transpileModule(fs.readFileSync('src/app/actions/tournament-access.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
new Function('module', 'exports', 'require', compiled)(action, action.exports, name => {
    if (name === '@/lib/auth') return { requireAdmin: async () => {
        if (!adminAllowed) throw Error('Forbidden')
        return { supabase: { from: () => query } }
    }}
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => ({ auth: { admin: { getUserById: async () => ({ data: { user: account } }) } } }) }
    if (name === '@/lib/supabase/recovery-client') return { createRecoveryClient: () => ({ auth: { signInWithOtp: async input => { sent.push(input); return {} } } }) }
    return require(name)
})
;(async () => {
    const send = action.exports.sendTournamentAccess
    assert.ok((await send(guardianId, email)).success)
    assert.deepEqual(sent[0], { email, options: { shouldCreateUser: true, emailRedirectTo: 'https://www.academycostabrava.com/torneos/inscripcion/verificar' } })
    guardian.user_id = 'linked'
    assert.ok((await send(guardianId, email)).success)
    assert.equal(sent[1].options.shouldCreateUser, false)
    assert.ok((await send(guardianId, 'stale@example.invalid')).error)
    account.email = 'other@example.invalid'
    assert.ok((await send(guardianId, email)).error)
    account.email = email
    account.banned_until = '2099-01-01'
    assert.ok((await send(guardianId, email)).error)
    guardian.user_id = null
    matches = [{ id: guardianId }, { id: 'duplicate' }]
    assert.ok((await send(guardianId, email)).error)
    adminAllowed = false
    await assert.rejects(send(guardianId, email), /Forbidden/)
    assert.equal(sent.length, 2)
    const { buildAuthConfig } = await import('../scripts/configure-auth-emails.mjs')
    const config = buildAuthConfig()
    for (const kind of ['confirmation','magic_link']) {
        const html = config['mailer_templates_' + kind + '_content']
        assert.match(html, /if eq .RedirectTo "https:\/\/www.academycostabrava.com\/torneos\/inscripcion\/verificar"/)
        assert.ok(html.includes('verificar#codigo={{ .Token }}'))
        assert.ok(html.split('{{ else }}')[1].includes(kind === 'confirmation' ? '/portal/codigo?type=signup' : '{{ .ConfirmationURL }}'))
    }
    console.log('PASS staff tournament links, recipient guards and templates. Provider simulated.')
})().catch(error => { console.error(error); process.exitCode = 1 })
