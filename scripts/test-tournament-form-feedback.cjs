// From the repository root with esbuild, Playwright and Chromium available:
// node scripts/test-tournament-form-feedback.cjs
// Render the real portal navigation and form. All requests, storage and submissions stay in the fixture.
const esbuild = require('esbuild')
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')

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
 import {EventRegistrationForm} from './src/app/(public)/torneos/inscripcion/registration-form'
 import {MobilePortalNav,SidebarNav} from './src/components/portal/sidebar-nav'
 import {christmasTournaments} from './src/lib/christmas-tournaments'
 const root=createRoot(document.querySelector('main'))
 const family={email:'qa@example.invalid',guardian:{full_name:'Familiar ficticio',phone:'600000000'},children:[{id:'p',full_name:'Jugador ficticio',birth_date:'2016-01-02'}],checkoutAttempts:[],registrations:[],catalog:{events:christmasTournaments,version:'qa',prices:[65,120,165],kit_price:55}}
 window.submits=[]
 if (location.pathname==='/torneos/inscripcion')root.render(<EventRegistrationForm family={family}/>)
 else root.render(innerWidth<680?<MobilePortalNav/>:<SidebarNav/>)`,
    },
    plugins: [
      {
        name: 'fixture',
        setup(b) {
          b.onResolve(
            {
              filter:
                /^(next\/(navigation|link|image)|@\/app\/(actions|portal|admin)\/.*|@\/components\/(event-registration-files|ui\/notification-bell|portal\/player-switcher)|\.\/shared-draft)$/,
            },
            (a) => ({ path: a.path, namespace: 'mock' }),
          )
          b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({
            loader: 'tsx',
            resolveDir: process.cwd(),
            contents:
              a.path === 'next/link'
                ? 'export const useLinkStatus=()=>({pending:false});export default function Link({children,prefetch,...p}){return <a {...p}>{children}</a>}'
                : a.path === 'next/image'
                  ? 'export default function Img(){return null}'
                  : `
 export const useRouter=()=>({refresh:()=>{}}), usePathname=()=>location.pathname
 export const NotificationBell=()=>null,PortalPlayerSwitcher=()=>null,PayReceiptButton=()=>null,CancelCheckout=()=>null,ConfirmationRefresh=()=>null,EventRegistrationFiles=()=>null
 export const openSharedDraft=async()=>({read:async()=>sessionStorage.getItem('saved'),write:async data=>sessionStorage.setItem('saved',data),flush:async()=>{},stillCurrent:async()=>true,clear:()=>sessionStorage.removeItem('saved')})
 export const submitEventRegistration=async data=>{window.submits.push(data);return window.succeed?{}:{error:"Revisa el teléfono"}}
 `,
          }))
        },
      },
    ],
  })
  const css = await require('postcss')([require('@tailwindcss/postcss')()]).process(
    require('fs').readFileSync('src/app/globals.css', 'utf8'),
    { from: process.cwd() + '/src/app/globals.css' },
  )
  const browser = await chromium.launch()
  try {
    for (const device of ['iPhone 13', 'Desktop Chrome']) {
      const p = await browser.newPage({ ...devices[device], serviceWorkers: 'block' })
      p.setDefaultTimeout(4500)
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.route('**/*', (r) =>
        new URL(r.request().url()).origin === 'http://localhost:4215'
          ? r.fulfill({
              contentType: 'text/html',
              body: '<meta name="viewport" content="width=device-width,initial-scale=1"><main style="width:100%;max-width:880px;margin:auto;padding:16px"></main>',
            })
          : r.abort(),
      )
      const mount = async () => {
        await p.addStyleTag({ content: css.css })
        await p.addScriptTag({ content: bundle.outputFiles[0].text })
      }
      await p.goto('http://localhost:4215/portal/dashboard')
      await mount()
      const click = async (l) => (devices[device].hasTouch ? l.tap() : l.click())
      if (devices[device].hasTouch) await click(p.getByRole('button', { name: /Más/ }))
      await click(p.locator('a[href="/torneos/inscripcion"]').first())
      await p.waitForURL('**/torneos/inscripcion')
      await mount()
      const form = p.locator('form')
      await form.locator('select').first().selectOption('p')
      assert.equal(await form.locator('[name=child_name]').inputValue(), 'Jugador ficticio')
      assert.equal(await form.locator('[name=birth_date]').inputValue(), '2016-01-02')
      const submit = p.getByRole('button', { name: /Enviar solicitud de inscripción/ })
      await submit.scrollIntoViewIfNeeded()
      assert.ok(await submit.isDisabled())
      const reason = p.locator('#torneos-pendientes')
      assert.equal(await submit.getAttribute('aria-describedby'), await reason.getAttribute('id'))
      await click(reason)
      await p.waitForFunction(() => document.activeElement?.id === 'elige-torneos')
      assert.ok(
        await p.locator('#elige-torneos').evaluate((el) => el.getBoundingClientRect().top < innerHeight),
      )
      await form.locator('[name=club]').fill('Ficticio')
      for (const [k, v] of [
        ['category', 'S10'],
        ['level', 'primera'],
        ['image_consent', 'no'],
      ])
        await form.locator('[name=' + k + ']').selectOption(v)
      await click(
        form
          .locator('label')
          .filter({ hasText: 'Champions Dream' })
          .first()
          .locator('input[type=checkbox]'),
      )
      for (const k of ['participation', 'privacy', 'terms']) await form.locator('[name=' + k + ']').check()
      assert.ok(await submit.isEnabled())
      assert.equal(await reason.count(), 0)
      await click(submit)
      assert.equal(await form.locator(':invalid').count(), 0)
      await p.getByText('Revisa el teléfono', { exact: true }).waitFor()
      await p.waitForTimeout(1000)
      const y = await p
        .getByText('Revisa el teléfono', { exact: true })
        .evaluate((el) => ({
          top: el.getBoundingClientRect().top,
          bottom: el.getBoundingClientRect().bottom,
          height: innerHeight,
          focus: document.activeElement === el,
        }))
      console.log(
        device,
        'after submit error',
        y,
        'attempts',
        await p.evaluate(() => window.submits.length),
      )
      assert.ok(y.top >= 0 && y.bottom <= y.height && y.focus)
      await p.evaluate(() => (window.succeed = true))
      await click(submit)
      const ok = p.getByText(/Solicitud recibida\. Espera/)
      await ok.waitFor()
      await p.waitForTimeout(760)
      const result = await p.evaluate(() =>
        window.submits.map((x) => [
          x.child_id,
          x.tournaments,
          x.request_id === window.submits[0].request_id,
        ]),
      )
      console.log(device, 'simulated retry', result, await ok.boundingBox())
      assert.deepEqual(result, [
        ['p', ['champions'], true],
        ['p', ['champions'], true],
      ])
      assert.ok(
        await ok.evaluate(
          (el) =>
            document.activeElement === el &&
            el.getBoundingClientRect().top >= 0 &&
            el.getBoundingClientRect().bottom <= innerHeight,
        ),
      )
      await click(p.getByRole('button', { name: 'Inscribir a otro hijo' }))
      await ok.waitFor({ state: 'detached' })
      assert.ok(await submit.isDisabled())
      assert.deepEqual(errors, [])
      console.log(
        'PASS',
        device,
        'portal, picker, visible error, same request on retry, confirmation and second child',
      )
      await p.close()
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err.message.slice(0, 600))
  process.exitCode = 1
})
