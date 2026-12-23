// Usage with Playwright and Chromium installed: node scripts/test-public-cart-controls.cjs [origin]
// Only the two read-only shop actions may run. Never submit the checkout form.
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const origin = new URL(process.argv[2] || 'http://localhost:3000').origin
const cases = [
  ['iPhone 13', 'es', /añadir al carrito/i, 'Consultando las opciones de pago…', 'Reducir cantidad', 'Aumentar cantidad', 'Quitar artículo'],
  ['Pixel 7', 'ca', /afegir a la cistella/i, 'Consultant les opcions de pagament…', 'Redueix la quantitat', 'Augmenta la quantitat', 'Treu l’article'],
  ['Desktop Chrome', 'en', /add to basket/i, 'Checking payment options…', 'Decrease quantity', 'Increase quantity', 'Remove item']
]

const prompts = {
  es: ['Selecciona tu talla', 'Selecciona tu color'],
  ca: ['Selecciona la teva talla', 'Selecciona el teu color'],
  en: ['Choose your size', 'Choose your colour'],
}

async function checkOptionPicker(page, locale, press, add) {
  for (const prompt of prompts[locale]) {
    const trigger = page.getByRole('button', { name: prompt, exact: true })
    const id = await page.locator('[id^="shop-product-"]').filter({ has: trigger }).first().getAttribute('id')
    const card = page.locator('#' + id + ' article')
    const select = card.locator('select')
    const options = await select.locator('option:not([value=""])').evaluateAll(nodes =>
      nodes.map(option => ({ value: option.value, disabled: option.disabled })))
    const open = card.getByRole('button', { name: prompt })
    await press(open)
    const dialog = page.getByRole('dialog', { name: prompt })
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await select.inputValue(), '')
    await press(open)
    await dialog.waitFor()
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
    const choices = dialog.getByRole('button').filter({ has: page.locator('span.font-bold') })
    assert.equal(await choices.count(), options.length)
    for (const [index, option] of options.entries()) {
      const choice = choices.nth(index)
      assert.equal(await choice.locator('span').first().innerText(), option.value)
      assert.equal(await choice.isDisabled(), option.disabled)
    }
    const index = options.findIndex(option => !option.disabled)
    await press(choices.nth(index))
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await select.inputValue(), options[index].value)
    assert.ok(await card.getByRole('button', { name: add }).isEnabled())
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('academy_cart') || '[]').length), 0)
  }
}

async function check(browser, [device, locale, add, pending, minus, plus, remove]) {
  const profile = devices[device]
  const ctx = await browser.newContext({ ...profile, serviceWorkers: 'block' })
  ctx.setDefaultTimeout(12000)
  let resume
  const pause = new Promise(resolve => { resume = resolve })
  try {
    await ctx.addCookies([{ name: 'academy_locale', value: locale, url: origin }])
    await ctx.route('**/*', async route => {
      const req = route.request()
      if (['GET', 'HEAD'].includes(req.method())) return route.continue()
      if (req.url() !== origin + '/tienda' || !req.headers()['next-action']) return route.abort()
      if (req.postData() === '[]') await pause
      else if (!/^\[\["[a-f0-9-]{36}"\]\]$/.test(req.postData() || '')) return route.abort()
      return route.continue()
    })
    const page = await ctx.newPage()
    const press = locator => profile.hasTouch ? locator.tap() : locator.click()
    await page.goto(origin + '/tienda')
    await checkOptionPicker(page, locale, press, add)
    const card = page.locator('#tienda article').filter({ has: page.locator('select option:not([value=""]):enabled') }).last()
    const select = card.locator('select')
    await select.selectOption(await select.locator('option:not([value=""]):enabled').first().getAttribute('value'))
    await press(card.getByRole('button', { name: add }))
    const panel = page.getByRole('dialog')
    await panel.waitFor()
    const notice = panel.getByRole('status')
    assert.equal(await notice.innerText(), pending, 'Do not announce a payment method before it is known')
    resume()
    await panel.getByText(pending).waitFor({ state: 'hidden' })
    assert.ok((await notice.innerText()).length > 0)
    const control = name => panel.getByRole('button', { name, exact: true })
    // Wait for the drawer to slide fully into the viewport before measuring.
    await control(remove).click({ trial: true })
    for (const name of [minus, plus, remove]) {
      const box = await control(name).boundingBox()
      assert.ok(box.width >= 44 && box.height >= 44, name)
    }
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
    const title = panel.getByRole('heading').first()
    if (await control(plus).isEnabled()) {
      await press(control(plus))
      await title.filter({ hasText: '(2)' }).waitFor()
      await press(control(minus))
      await title.filter({ hasText: '(1)' }).waitFor()
    }
    await press(control(remove))
    await title.filter({ hasText: '(0)' }).waitFor()
    console.log('PASS', device, locale, 'size and colour selection, cancellation, loading, labels, touch targets, basket removal')
  } finally { resume(); await ctx.close() }
}

async function main() {
  const browser = await chromium.launch()
  try { for (const data of cases) await check(browser, data) }
  finally { await browser.close() }
}
main().catch(error => { console.error(error.message.slice(0, 480)); process.exitCode = 1 })
