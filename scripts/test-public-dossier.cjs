// Run against a production build. Development mode skips Next.js prefetch.
const assert = require('node:assert/strict')
const { chromium, devices } = require('playwright')
const origin = new URL(process.argv[2] || 'http://localhost:3000').origin
const dossier = new URL('/dossier-tecnificacion-2026-27.pdf', origin)

async function check(browser, device) {
  const profile = devices[device]
  const ctx = await browser.newContext({ ...profile, serviceWorkers: 'block' })
  ctx.setDefaultTimeout(15000)
  try {
    const page = await ctx.newPage()
    const requests = []
    const isDossier = req => new URL(req.url()).pathname === dossier.pathname
    ctx.on('request', req => {
      if (isDossier(req)) requests.push(req.resourceType())
    })
    await page.goto(origin)
    const link = page.getByRole('link', { name: /descargar dossier pdf/i })
    assert.equal(await link.getAttribute('href'), dossier.pathname)
    await link.scrollIntoViewIfNeeded()
    if (!profile.hasTouch) await link.hover()
    const [response] = await Promise.all([
      ctx.waitForEvent('response', r => isDossier(r) && r.request().isNavigationRequest()),
      profile.hasTouch ? link.tap() : link.click()
    ])
    assert.ok(response.ok())
    assert.match(response.headers()['content-type'], /^application\/pdf/)
    assert.deepEqual(requests.filter(type => type !== 'document'), [], 'The PDF is not a Next.js route')
    console.log('PASS', device, 'dossier opens as a document without route prefetch')
  } finally { await ctx.close() }
}

async function main() {
  const browser = await chromium.launch()
  try {
    await check(browser, 'Desktop Chrome')
    await check(browser, 'iPhone 13')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error.message.slice(0, 480)); process.exitCode = 1 })
