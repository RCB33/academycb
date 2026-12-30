// Run against a local /inscripcion with the 2026/27 test plans and groups.
// No submissions. The only allowed POST opens the anonymous draft.
const assert = require('node:assert/strict')
const { chromium, devices } = require('playwright')
const origin = 'http://localhost:41232'
const labels = { es: 'enero de 2027', ca: 'gener de 2027', en: 'January 2027' }

async function test(browser, locale) {
  const page = await browser.newPage({ ...devices['Pixel 7'], serviceWorkers: 'block' })
  const errors = []
  page.setDefaultTimeout(7500)
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push([r.status(), r.url()]) })
  await page.context().addCookies([{ name: 'academy_locale', value: locale, url: origin }])
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (req.method() === 'GET' || (req.method() === 'POST' &&
        url.pathname === '/api/enrollment/session' && req.postDataJSON().action === 'open')) return route.continue()
    errors.push(req.method() + ' ' + url.pathname)
    return route.abort()
  })
  await page.goto(origin + '/inscripcion')
  const cards = page.locator('[aria-labelledby="academy-enrollment-title"] article')
  const field = name => page.locator('[name=player_0_' + name + ']')
  const quote = page.locator('[aria-live="polite"] dl')
  await field('plan_id').waitFor()
  for (const [index, price] of [75, 140].entries()) {
    const card = cards.nth(index)
    const note = card.locator('p').last()
    assert.equal(((await card.innerText()).match(/Matrícula/g) || []).length, 1)
    assert.ok((await note.innerText()).includes(labels[locale]))
    assert.match(await note.innerText(), /100\s*%/)
    assert.ok((await note.evaluate(e => e.previousElementSibling.innerText)).includes(price + ' €'))
    assert.ok(await note.evaluate(e => e.scrollWidth <= e.clientWidth))
    await field('plan_id').selectOption({ index: index + 1 })
    await field('group_id').selectOption({ index: 1 })
    if (index) await field('second_group_id').selectOption({ index: 1 })
    for (const [date, rate] of [['2027-01-08', 100], ['2027-01-09', 75], ['2027-01-15', 75], ['2027-01-16', 50], ['2027-01-22', 50], ['2027-01-23', 25], ['2027-02-08', 75]]) {
      await field('start_date').fill(date)
      await quote.locator('dt').first().filter({ hasText: rate + ' %' }).waitFor()
      assert.ok(await quote.locator('dd').evaluateAll(nodes => nodes.every(node =>
        getComputedStyle(node).whiteSpace === 'nowrap' && node.scrollWidth <= node.clientWidth &&
        node.getBoundingClientRect().right <= innerWidth)))
      assert.equal(await quote.locator('dd').first().innerText(), (price * rate / 100).toFixed(2) + ' €')
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS', locale, 'mobile, both prices, January cutoffs and February control')
  await page.close()
}

;(async () => {
  const browser = await chromium.launch()
  try {
    for (const locale of Object.keys(labels)) await test(browser, locale)
  } finally {
    await browser.close()
  }
})().catch(err => { console.error(err); process.exitCode = 1 })
