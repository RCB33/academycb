// Run from the repository root. Add an origin to check the served pages as well.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = 'src/app/(public)'
// iOS also probes size-specific fallback names before the generic icon.
const aliases = ['', '-120x120', '-240x240'].flatMap(size =>
  ['', '-precomposed'].map(suffix => 'apple-touch-icon' + size + suffix + '.png'))
const icon = fs.readFileSync('src/app/apple-icon.png')

async function check() {
  const issues = []
  for (const name of aliases) {
    const file = path.join('public', name)
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(icon)) issues.push(name)
  }
  for (const file of fs.readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.tsx')) continue
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    const count = (source.match(/<main\b/g) || []).length
    if (count !== (file === 'layout.tsx' ? 1 : 0)) issues.push(file)
  }
  assert.deepEqual(issues, [], 'Public layout owns the main landmark and all iOS icon aliases must match')
  const origin = process.argv[2]
  if (origin) {
    for (const name of aliases) {
      const r = await fetch(new URL('/' + name, origin))
      assert.equal(r.status, 200, name)
      assert.match(r.headers.get('content-type'), /^image\/png/)
      assert.ok(Buffer.from(await r.arrayBuffer()).equals(icon), name)
    }
    for (const route of ['/portal', '/tienda', '/campus/inscripcion', '/inscripcion?access=1', '/privacidad-app', '/condiciones-app']) {
      const r = await fetch(new URL(route, origin))
      assert.equal(r.status, 200, route)
      const html = await r.text()
      assert.equal((html.match(/<main\b/g) || []).length, 1, route)
      assert.match(html, /<main\b[^>]*>[\s\S]*?<h1\b[\s\S]*?<\/main>/, route)
    }
  }
  console.log('PASS public main landmark and Apple icons', origin || 'local files')
}
check().catch(error => { console.error(error.message.slice(0, 650)); process.exitCode = 1 })
