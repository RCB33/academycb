// Run from the repository root with esbuild, Playwright and Chromium.
// Only the actions and router refresh are simulated. No accounts, email or backend.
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
 import {CampusWorkerRequests} from './src/app/equipo/campus/requests'
 const root=createRoot(document.querySelector('main'))
 const program={pack_price:197,weeks:[89,99,89].map((price,i)=>({id:String(i+1),label:'Turno '+(i+1),price}))}
 const campus={id:'c',name:'Campus ficticio',program}
 let requests=Array.from({length:5},(_,i)=>({id:String(i),child_name:'Jugador '+i,birth_date:'2015-03-20',activity_name:campus.name,
 guardian_name:'Tutor de prueba',phone:'600000000',email:'qa@example.invalid',program,editions:[campus],position:'',weeks:['2'],sibling:false,paymentMethod:'transfer',
 enrolled:false,closed:false,acceptance:{weekRevision:0,kind:'campus',status:'interested',amount:99,campusId:'c',campuses:[campus]}}))
 window.refresh=()=>root.render(<CampusWorkerRequests requests={requests}/>)
 window.save=async d=>{
  window.saved=d
  requests=requests.map(r=>r.id!==d.id?r:{...r,...d.changes,acceptance:{...r.acceptance,amount:197,weekRevision:1}})
  return {success:true}
 }
 window.accept=async d=>{
  window.payload=d
  if(!window.retry){window.retry=true;return {error:'Reintento de prueba'}}
  requests=requests.map(r=>r.id!==d.id?r:{...r,enrolled:true,closed:true,acceptance:{...r.acceptance,status:'enrolled'}})
  return {success:true,message:'La plaza ya está aceptada. Revisa el acceso o el envío del correo con administración: aviso de prueba.'}
 }
 window.refresh()`,
    },
    plugins: [
      {
        name: 'fixture',
        setup(b) {
          b.onResolve({ filter: /^(next\/navigation|@\/app\/actions\/.*)$/ }, (a) => ({
            path: a.path,
            namespace: 'mock',
          }))
          b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            contents: `
 export const useRouter=()=>({refresh:()=>window.refresh()}), saveCampusRequestReview=()=>{},saveCampusRegistration=data=>window.save(data),acceptSectionRegistration=data=>window.accept(data)
 export const getSectionContacts=async()=>({context:{submitted:{name:'Tutor de prueba',phone:'600000000',email:'qa@example.invalid'},revision:'test'}})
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
      p.on('dialog', (d) => d.accept())
      await p.goto('http://localhost:4215/equipo/campus')
      await mount()
      const last = p.locator('#solicitud-4')
      await last.getByText('Editar inscripción de Campus').click()
      await last.getByText('Elegir pack completo', { exact: false }).click()
      assert.match(await last.locator('[aria-live="polite"]').innerText(), /197/)
      await last.locator('input[name=size]').fill('M')
      await last.getByText('Guardar cambios').click()
      const saved = p.getByText(/Inscripción guardada/)
      await saved.waitFor()
      const visible = async (l) =>
        l.evaluate((el) => {
          const box = el.getBoundingClientRect()
          return box.top >= 0 && box.bottom <= innerHeight
        })
      const inView = await visible(saved)
      console.log(device, 'save in viewport', inView)
      assert.deepEqual(await p.evaluate(() => window.saved.changes), { weeks: ['1', '2', '3'], size: 'M' })
      await last.getByText('Revisar importe y aceptar plaza', { exact: true }).click()
      assert.equal(await last.locator('input[type=number]').inputValue(), '197')
      await last.locator('[name=contactConfirmed]').check()
      await last.locator('[name=reviewed]').check()
      const accept = last.getByText('Aceptar plaza y enviar confirmación')
      await accept.click()
      await last.getByText('Reintento de prueba').waitFor()
      await accept.click()
      await last.waitFor({ state: 'detached' })
      const payload = await p.evaluate(() => window.payload)
      assert.equal(payload.week_revision, 1)
      assert.equal(payload.amount, 197)
      const warning = p.getByText(/aviso de prueba/)
      const noticeVisible = (await warning.count()) === 1 && (await visible(warning))
      console.log(device, 'email warning still visible', noticeVisible)
      assert.deepEqual(errors, [])
      assert.ok(inView && noticeVisible)
      await p.getByLabel('Filtrar solicitudes de Campus').selectOption('all')
      await last.getByText('Plaza aceptada', { exact: true }).waitFor()
      assert.equal(await warning.count(), 0)
      assert.equal(await accept.count(), 0)
      await p.close()
      console.log(
        'PASS',
        device,
        'pack saved, retry, acceptance, email warning after refresh and closed request',
      )
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
