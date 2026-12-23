// With Playwright and its Chromium installed: node scripts/test-public-catalog.cjs [origin]
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const origin = process.argv[2] || 'http://localhost:3000'

async function check(browser, device, locale, trigger, title) {
  const profile = devices[device]
  const context = await browser.newContext({ ...profile, serviceWorkers: 'block' })
  try {
    await context.addCookies([{ name: 'academy_locale', value: locale, url: origin }])
    await context.route('**/*', route => ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort())
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const response = await page.goto(origin + '/tienda', { waitUntil: 'domcontentloaded' })
    assert.equal(response.status(), 200)
    const cards = page.locator('#tienda article')
    const names = await cards.locator('h3').allTextContents()
    assert.ok(names.length, 'Expected a populated shop')
    const press = button => profile.hasTouch ? button.tap() : button.click()
    const open = page.getByRole('button', { name: trigger })
    const panel = page.getByRole('dialog', { name: title })
    const options = panel.locator('li button')
    await page.waitForLoadState('load')
    const filters = page.locator('#tienda button[aria-pressed]')
    assert.equal(await filters.count(),4)
    for (const filter of await filters.all()) {
      await press(filter)
      assert.equal(await filter.getAttribute('aria-pressed'),'true')
      assert.ok(await cards.count() < names.length || await filters.first().getAttribute('aria-pressed') === 'true')
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    }
    await press(open)
    await panel.waitFor()
    assert.equal(await options.count(), names.length)
    const rows = await options.allTextContents()
    names.forEach((name, i) => assert.ok(rows[i].includes(name) && rows[i].includes('€')))
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
    if (process.env.CATALOG_SCREENSHOT && locale === 'es') {
      await panel.evaluate(el => Promise.all(el.getAnimations().map(anim => anim.finished)))
      await page.screenshot({ path: process.env.CATALOG_SCREENSHOT, scale: 'css' })
    }
    if (profile.hasTouch) await press(panel.locator(':scope > button'))
    else await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
    for (const index of [0, names.length - 1]) {
      await press(open)
      await press(options.nth(index))
      await panel.waitFor({ state: 'detached' })
      await page.waitForFunction(i => {
        const card = document.querySelectorAll('#tienda article')[i]
        const rect = card.getBoundingClientRect()
        return document.activeElement === card.parentElement && rect.top >= 64 && rect.top < innerHeight
      }, index)
      assert.deepEqual(await cards.locator('h3').allTextContents(),names)
    }
    assert.deepEqual(errors, [])
    console.log('PASS', device, locale, names.length, 'products, dismiss, first and last, filters and reset')
  } finally {
    await context.close()
  }
}

async function main() {
  const browser = await chromium.launch()
  try {
    await Promise.all([
      check(browser, 'iPhone 13', 'es', /ver catálogo completo/i, 'Catálogo completo'),
      check(browser, 'Pixel 7', 'ca', /veure el catàleg complet/i, 'Catàleg complet'),
      check(browser, 'Desktop Chrome', 'en', /view full catalogue/i, 'Full catalogue')
    ])
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
