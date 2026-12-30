// Real Academy review form, synthetic data and mocked actions.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { chromium, devices } = require('playwright')
;(async () => {
  const bundle = await require('esbuild').build({
    bundle: true,
    write: false,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
 import {createRoot} from 'react-dom/client'
 import {AcademyRequestReview} from './src/components/management/academy-request-review'
 const context={revision:'a'.repeat(32),child_id:null,fee_exempt:false,plus_recorded:false,request:{id:'qa',child_name:'QA',guardian_name:'QA',email:'qa@example.invalid',phone:'000',status:'new',notes:null,academy_details:{start_date:'2026-12-01',payment_choice:'monthly_card',plan:{name:'Academia',price:75,enrollment_fee:30,season_start:'2026-09-15',season_end:'2027-05-31'},groups:[],quote:{plus:50}}}}
 const root=createRoot(document.querySelector('main'))
 window.context=context;window.saves=0;window.accepts=0
 window.mount=()=>root.render(<AcademyRequestReview context={window.context} key={window.saves}/>)
 window.mount()
 `,
    },
    plugins: [
      {
        name: 'fixture',
        setup(b) {
          b.onResolve({ filter: /^(next\/link|@\/app\/actions\/.*)$/ }, (a) => ({
            path: a.path,
            namespace: 'mock',
          }))
          b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            resolveDir: process.cwd(),
            loader: 'tsx',
            contents: `
 export default function Link(props){return <a {...props}/>}
 export const convertEnrollmentRequest=()=>{window.accepts++;throw Error("Must not accept")},refreshAcademyRequestReview=()=>{}
 export async function saveAcademyReviewDraft(id,revision,input){if(window.fail){window.fail=false;return {success:false,error:'No se pudo guardar la prueba.'}}window.saves++;window.context={...window.context,review_draft:{input,saved_at:new Date().toISOString()}};return {success:true,context:window.context}}
 `,
          }))
        },
      },
    ],
  })
  const css = await require('postcss')([require('@tailwindcss/postcss')()]).process(
    fs.readFileSync('src/app/globals.css', 'utf8'),
    { from: process.cwd() + '/src/app/globals.css' },
  )
  const browser = await chromium.launch()
  try {
    for (const device of ['Pixel 7', 'Desktop Chrome']) {
      const p = await browser.newPage({ ...devices[device], serviceWorkers: 'block' })
      p.setDefaultTimeout(4000)
      p.on('pageerror', (e) => console.log(e.message.slice(0, 160)))
      await p.route('**/*', (r) =>
        new URL(r.request().url()).origin === 'http://localhost:4215'
          ? r.fulfill({
              contentType: 'text/html',
              body: '<meta name="viewport" content="width=device-width,initial-scale=1"><main style="width:100%;max-width:980px;margin:auto;padding:16px"></main>',
            })
          : r.abort(),
      )
      await p.goto('http://localhost:4215/')
      await p.addStyleTag({ content: css.css })
      await p.addScriptTag({ content: bundle.outputFiles[0].text })
      await p.clock.setFixedTime(new Date('2026-12-30T09:30:00Z'))
      const date = p.locator('#review-start-date')
      await date.fill('2027-01-19')
      assert.ok((await p.locator('body').innerText()).includes('37,50'))
      const save = p.getByRole('button', { name: 'Guardar revisión', exact: true })
      const press = () => (devices[device].hasTouch ? save.tap() : save.click())
      const assertVisible = async (el) => {
        await el.waitFor()
        await p.waitForFunction(() => {
          const e = document.activeElement,
            box = e.getBoundingClientRect()
          return (
            ['alert', 'status'].includes(e.getAttribute('role')) &&
            box.top >= 0 &&
            box.bottom <= innerHeight
          )
        })
        assert.ok(await el.evaluate((e) => document.activeElement === e))
      }
      await p.evaluate(() => {
        window.fail = true
      })
      await press()
      await assertVisible(p.getByText('No se pudo guardar la prueba.'))
      assert.equal(await date.inputValue(), '2027-01-19')
      await press()
      const status = p.getByText('Revisión guardada.', { exact: false }).filter({ hasText: 'Puedes salir' })
      await assertVisible(status)
      await p.evaluate(() => window.mount())
      await status.waitFor({ state: 'hidden' })
      assert.equal(await date.inputValue(), '2027-01-19')
      assert.deepEqual(await p.evaluate(() => [window.saves, window.accepts]), [1, 0])
      console.log('PASS', device, 'January 19 at 50%, saved and restored on reopen without accepting')
      await p.close()
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err.message.slice(0, 320), err.stack.split('\n').slice(-2))
  process.exitCode = 1
})
