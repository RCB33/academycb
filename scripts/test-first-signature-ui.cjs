// Render the real signature dialog with fictitious siblings, no account, storage or network.
const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const { chromium, devices } = require('playwright')
;(async () => {
  const bundle = await esbuild.build({
    loader: { '.es6': 'js' },
    write: false,
    bundle: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
 import {createRoot} from 'react-dom/client'
 import {GlobalSignatureWrapper} from './src/components/portal/global-signature-wrapper'
 import {LocaleProvider} from './src/lib/i18n/client'
 const players=['Ana','Alex'].map((fullName,i)=>({id:String(i),fullName,options:{portal_internal:false,public_communications:false}}))
 window.messages=[];window.saved=[];window.refreshes=0
 createRoot(document.querySelector('main')).render(<LocaleProvider locale={location.hash.slice(1)}><GlobalSignatureWrapper guardianId="test" players={players} preferencesOnly={location.pathname.endsWith('documentos')}/></LocaleProvider>)`,
    },
    plugins: [
      {
        name: 'fixture',
        setup(b) {
          // Use the library's ESM source. esbuild wraps the legacy CommonJS build twice.
          b.onResolve({ filter: /^trim-canvas$/ }, () => ({
            path: require.resolve('trim-canvas/index.es6'),
          }))
          b.onResolve(
            { filter: /^(next\/(navigation|link)|sonner|@\/app\/actions\/signatures)$/ },
            (a) => ({ path: a.path, namespace: 'mock' }),
          )
          b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            resolveDir: process.cwd(),
            loader: 'tsx',
            contents: `
 export default function Link(props){return <a {...props}/>}
 export const useRouter=()=>({refresh(){window.refreshes++}})
 export const toast={error:m=>window.messages.push(m),success:m=>window.messages.push(m)}
 export async function createSignature(data){
  if(window.fail){window.fail=false;return {success:false,error:'Prueba de error'}}
  window.saved.push({png:data.signatureBase64.startsWith('data:image/png;base64,'),confirmed:data.confirmed,choices:data.playerConsents})
  return {success:true}
 }
 export async function saveImageConsentChoices(data){window.saved.push(data);return {success:true}}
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
    for (const [device, locale] of [
      ['iPhone SE', 'es'],
      ['Pixel 7', 'ca'],
      ['Desktop Chrome', 'en'],
    ]) {
      const p = await browser.newPage({ ...devices[device], serviceWorkers: 'block' })
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('console', (e) => {
        if (e.type() === 'error') console.log(e.text().slice(0, 200))
      })
      p.setDefaultTimeout(4000)
      await p.route('**/*', (r) =>
        new URL(r.request().url()).origin === 'http://localhost:4215'
          ? r.fulfill({
              contentType: 'text/html',
              body: '<meta name="viewport" content="width=device-width,initial-scale=1"><main></main>',
            })
          : r.abort(),
      )
      const open = async (route) => {
        await p.goto('http://localhost:4215/portal/' + route + '#' + locale)
        await p.addStyleTag({ content: css.css })
        await p.addScriptTag({ content: bundle.outputFiles[0].text })
        await p.getByRole('dialog').waitFor()
        await p.waitForTimeout(300)
      }
      const click = (l) => (devices[device].hasTouch ? l.tap() : l.click())
      await open('pagos')
      const dialog = p.getByRole('dialog'),
        canvas = dialog.locator('canvas'),
        boxes = dialog.getByRole('checkbox')
      const submit = dialog.locator('button.bg-gold')
      assert.equal(await boxes.count(), 5)
      assert.ok(await submit.isDisabled())
      await click(boxes.last())
      await click(boxes.nth(0))
      assert.ok(await submit.isDisabled())
      await click(boxes.last())
      assert.ok(await submit.isEnabled())
      await click(submit)
      assert.equal(await p.evaluate(() => window.saved.length), 0)
      await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const pos = await canvas.boundingBox()
      const ink = () => canvas.evaluate((c) => c.toDataURL())
      const empty = await ink()
      await p.mouse.move(pos.x + 20, pos.y + 30)
      await p.mouse.down()
      await p.mouse.move(pos.x + 100, pos.y + 100, { steps: 10 })
      await p.mouse.up()
      await p.waitForTimeout(100)
      const marked = await ink()
      assert.ok(empty !== marked)
      const { width, height } = p.viewportSize()
      await p.setViewportSize({ width, height: height - 50 })
      await p.waitForTimeout(250)
      const preserved = marked === (await ink())
      console.log(
        device,
        'signature survives changing viewport height',
        preserved,
        'overflow',
        await dialog.evaluate((e) => e.scrollWidth - e.clientWidth),
      )
      assert.ok(preserved)
      await p.setViewportSize({ width: width < 600 ? width + 90 : 400, height: height - 50 })
      await p.waitForTimeout(200)
      assert.ok(marked === (await ink()))
      const aligned = await canvas.evaluate(
        (c) => Math.abs(c.getContext('2d').getTransform().a * c.clientWidth - c.width) < 1,
      )
      console.log(device, 'new strokes aligned', aligned)
      assert.ok(aligned)
      await p.evaluate(() => {
        window.fail = true
      })
      await click(submit)

      await p.waitForFunction(() => window.messages.includes('Prueba de error'))
      assert.ok(marked === (await ink()))
      await click(submit)
      await dialog.waitFor({ state: 'hidden' })
      const result = await p.evaluate(() => [location.pathname, window.refreshes, window.saved])
      assert.deepEqual(result, [
        '/portal/pagos',
        1,
        [
          {
            png: true,
            confirmed: true,
            choices: [
              { childId: '0', options: { portal_internal: true, public_communications: false } },
              { childId: '1', options: { portal_internal: false, public_communications: false } },
            ],
          },
        ],
      ])
      await open('documentos')
      assert.equal(await canvas.count(), 0)
      await click(boxes.last())
      await click(submit)
      await dialog.waitFor({ state: 'hidden' })
      assert.deepEqual(await p.evaluate(() => [location.pathname, window.refreshes, window.saved.length]), [
        '/portal/documentos',
        1,
        1,
      ])
      assert.deepEqual(errors, [])
      await p.close()
      console.log(
        'PASS',
        device,
        locale,
        'one signature for two children, error retry, same page and preference-only update',
      )
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err.message.slice(0, 480), err.stack?.split('\n').slice(-2))
  process.exitCode = 1
})
