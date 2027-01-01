// Local calendar widget, real translations and CSS, synthetic events only.
const assert = require('node:assert/strict')
const { chromium, devices } = require('playwright')
const esbuild = require('esbuild')
;(async () => {
  const bundle = await esbuild.build({
    write: false,
    bundle: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
 import {createRoot} from 'react-dom/client'
 import {MonthlyCalendar} from './src/components/ui/monthly-calendar'
 import {LocaleProvider} from './src/lib/i18n/client'
 const events=[
  {id:'training',title:'Entrenamiento de tecnificación del grupo de los domingos',start_date:'2026-12-27T09:00:00Z',end_date:'2026-12-27T10:30:00Z',location:'Campo de prueba',category_name:'Grupo A'},
  {id:'camp',title:'Campus de prueba',source_type:'campus',start_date:'2026-12-27T23:00:00Z',end_date:'2027-01-07T23:00:00Z',is_all_day:true}
 ]
 createRoot(document.querySelector('main')).render(<LocaleProvider locale={location.hash.slice(1)}><MonthlyCalendar events={events}/></LocaleProvider>)`,
    },
  })
  const css = await require('postcss')([require('@tailwindcss/postcss')()]).process(
    require('fs').readFileSync('src/app/globals.css', 'utf8'),
    { from: process.cwd() + '/src/app/globals.css' },
  )
  const browser = await chromium.launch()
  try {
    for (const [device, locale, back, next, close, timezoneId] of [
      ['iPhone SE', 'es', 'Mes anterior', 'Mes siguiente', 'Cerrar', 'Europe/Madrid'],
      ['Pixel 7', 'ca', 'Mes anterior', 'Mes següent', 'Tancar', 'Atlantic/Canary'],
      ['Desktop Chrome', 'en', 'Previous month', 'Next month', 'Close', 'Asia/Tokyo'],
    ]) {
      const page = await browser.newPage({
        ...devices[device],
        timezoneId,
        serviceWorkers: 'block',
      })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.clock.setFixedTime(new Date('2026-12-31T23:01:00Z'))
      page.setDefaultTimeout(3000)
      await page.route('**/*', (r) =>
        new URL(r.request().url()).origin === 'http://localhost:4215'
          ? r.fulfill({
              contentType: 'text/html',
              body: '<meta name="viewport" content="width=device-width,initial-scale=1"><main style="width:100%;max-width:980px;margin:auto;padding:28px"></main>',
            })
          : r.abort(),
      )
      await page.goto('http://localhost:4215/portal/calendario#' + locale)
      await page.addStyleTag({ content: css.css })
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const press = (el) => (devices[device].hasTouch ? el.tap() : el.click())
      // January in Madrid while it is still December in the Canary Islands.
      assert.match(await page.locator('h2').first().innerText(), /2027/, timezoneId)
      assert.equal(await page.locator('span.bg-navy').innerText(), '1', timezoneId)
      await press(page.getByRole('button', { name: back }))
      assert.match(await page.locator('h2').first().innerText(), /2026/)
      const camp = page.locator('[title="Campus de prueba"]')
      assert.equal(await camp.count(), 7, timezoneId) // Dec 28 to Jan 3 on the December grid
      const training = page.locator('[title^="Entrenamiento"]')
      await training.waitFor()
      await press(training)
      const dialog = page.getByRole('dialog')
      console.log(
        device,
        'title clipped:',
        await training.evaluate((e) => e.firstElementChild.scrollWidth > e.firstElementChild.clientWidth),
        'opened:',
        await dialog.count(),
      )
      if (!(await dialog.count())) {
        process.exitCode = 1
        continue
      }
      const info = await dialog.innerText()
      for (const detail of [
        'Entrenamiento de tecnificación del grupo de los domingos',
        'Campo de prueba',
        'Grupo A',
        '10:00',
        '11:30',
      ])
        assert.ok(info.includes(detail), info)
      await press(dialog.getByRole('button', { name: close }))
      await dialog.waitFor({ state: 'hidden' })
      await press(page.getByRole('button', { name: next }))
      assert.match(await page.locator('h2').first().innerText(), /2027/)
      assert.equal(await camp.count(), 11, timezoneId) // Ends Jan 7, excluding midnight on Jan 8
      await press(camp.last())
      assert.match(await dialog.innerText(), /2026[\s\S]*7.*2027/)
      assert.match(await dialog.innerText(), /campus completo|campus complet|whole camp/)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await press(page.getByRole('button', { name: back }))
      await training.focus()
      await page.keyboard.press('Enter')
      await dialog.waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      assert.deepEqual(errors, [])
      console.log(
        'PASS',
        device,
        locale,
        'group, time, location, month navigation, multi-day dates, close, Escape and keyboard',
      )
      await page.close()
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err.message.slice(0, 420))
  process.exitCode = 1
})
