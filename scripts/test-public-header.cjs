// node scripts/test-public-header.cjs [origin] with Playwright and Chromium.
// Public pages only. Check both the keyboard order and the destination of each link.
const assert = require('node:assert/strict')
const { chromium, devices } = require('playwright')
const origin = new URL(process.argv[2] || 'http://localhost:3000').origin

async function check(browser, device, stops) {
  const profile = devices[device]
  const ctx = await browser.newContext({ ...profile, serviceWorkers: 'block' })
  ctx.setDefaultTimeout(12000)
  try {
    await ctx.route('**/*', route => {
      const req = route.request()
      const url = new URL(req.url())
      const session = url.origin === origin && url.pathname === '/api/enrollment/session'
      if (['GET', 'HEAD'].includes(req.method()) || (session && req.postDataJSON()?.action === 'open')) return route.continue()
      return route.abort()
    })
    const page = await ctx.newPage()
    const header = page.locator('header').first()
    const press = locator => profile.hasTouch ? locator.tap() : locator.click()
    await page.goto(origin)
    await header.getByRole('button', { name: /abrir carrito/i }).focus()
    for (const stop of stops) {
      await page.keyboard.press('Tab')
      const target = await page.evaluate(() => {
        const node = document.activeElement
        if (!node.offsetHeight || !node.offsetWidth) return 'invisible'
        return node.tagName === 'SUMMARY' ? 'menu' : node.pathname || node.tagName
      })
      assert.equal(target, stop, device + ' focus order')
    }
    assert.equal(await header.locator('a button').count(), 0)
    for (const [path, name, selector] of [
      ['/portal', /acceso familias/i, 'input[type=email]'],
      ['/inscripcion', /^inscribirse$/i, '[name=guardian_name]']
    ]) {
      if (!stops.includes(path)) await press(header.locator('summary'))
      await press(header.getByRole('link', { name }).first())
      await page.waitForURL(origin + path)
      await page.locator(selector).first().waitFor()
      if (path === '/portal') await page.goto(origin)
    }
    console.log('PASS', device, 'keyboard, family access and registration')
  } finally { await ctx.close() }
}

async function main() {
  const browser = await chromium.launch()
  try {
    await check(browser, 'iPhone 13', ['menu'])
    await check(browser, 'iPad Mini', ['/portal', 'menu'])
    await check(browser, 'Desktop Chrome', ['/portal', '/inscripcion'])
  } finally { await browser.close() }
}
main().catch(error => { console.error(error.message.slice(0, 480)); process.exitCode = 1 })
