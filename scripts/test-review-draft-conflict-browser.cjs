// Real review component rendered in Chromium, two independent tabs share a mocked server revision.
// All requests are intercepted. No external network, data or credentials.
const assert=require('node:assert/strict'),fs=require('node:fs')
const {chromium,devices}=require('playwright')
const init={revision:'a'.repeat(32),child_id:null,fee_exempt:false,plus_recorded:false,request:{id:'qa',child_name:'QA',guardian_name:'QA',email:'qa@example.invalid',phone:'000',status:'new',notes:null,academy_details:{start_date:'2027-01-08',payment_choice:'monthly_card',plan:{name:'Academia',price:75,enrollment_fee:30,season_start:'2026-09-15',season_end:'2027-05-31'},groups:[],quote:{plus:50}}}}
const origin='http://localhost:4215'
;(async()=>{
const bundle=await require('esbuild').build({bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {AcademyRequestReview} from './src/components/management/academy-request-review';fetch('/fixture').then(r=>r.json()).then(context=>createRoot(document.querySelector('main')).render(<AcademyRequestReview context={context}/>));`},plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^(next\/link|@\/app\/actions\/.*)$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({resolveDir:process.cwd(),loader:'tsx',contents:`export default function Link(props){return <a {...props}/>};async function call(action,data){return fetch('/mock/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}).then(r=>r.json())};export const convertEnrollmentRequest=(id,input)=>call('accept',{id,input});export const refreshAcademyRequestReview=(id)=>call('refresh',{id});export const saveAcademyReviewDraft=(id,revision,input)=>call('save',{id,revision,input});`}))}}]})
const css=await require('postcss')([require('@tailwindcss/postcss')()]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:process.cwd()+'/src/app/globals.css'})
const browser=await chromium.launch()
try{
for(const device of ['Pixel 7','Desktop Chrome']){
 for(const choice of ['local','saved']){
  let server=structuredClone(init),writes=0,attempts=0,refreshes=0,accepts=0,unexpected=0
  let session=await browser.newContext({...devices[device],serviceWorkers:'block'});
  await session.route('**/*',async r=>{
   const url=new URL(r.request().url());if(url.origin!==origin){unexpected++;return r.abort()}
   const reply=body=>r.fulfill({contentType:'application/json',body:JSON.stringify(body)})
   if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><main style="width:100%;max-width:980px;margin:auto;padding:16px"></main>'})
   if(url.pathname==='/fixture')return reply(server)
   if(url.pathname==='/mock/refresh'){refreshes++;return reply({success:true,context:server})}
   if(url.pathname==='/mock/accept'){accepts++;return reply({success:false,error:'Synthetic acceptance denied'})}
   if(url.pathname==='/mock/save'){
    attempts++;const req=r.request().postDataJSON();assert.equal(req.id,'qa')
    if(req.revision!==server.revision)return reply({success:false,error:'La solicitud ha cambiado'})
    writes++;server={...server,revision:String.fromCharCode(97+writes).repeat(32),review_draft:{saved_at:new Date(Date.UTC(2026,11,30,10,writes)).toISOString(),input:req.input}}
    return reply({success:true,context:server})
   }
   unexpected++;return r.abort()
  })
  const pages=await Promise.all([session.newPage(),session.newPage()]);const [a,b]=pages
  const date=p=>p.locator('#review-start-date'),price=p=>p.locator('input[type=number]').first(),reason=p=>p.getByPlaceholder('Por ejemplo, descuento acordado con la familia'),payment=p=>p.locator('select').first(),save=p=>p.getByRole('button',{name:'Guardar revisión',exact:true}),accept=p=>p.getByRole('button',{name:'Aceptar plaza y enviar bienvenida'})
  for(const p of pages){p.setDefaultTimeout(5000);await p.goto(origin+'/');await p.addStyleTag({content:css.css});await p.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'));await p.addScriptTag({content:bundle.outputFiles[0].text});await date(p).waitFor()}
  for(const [p,d,n,method,m] of [[a,'2027-01-15','55','cash','Acuerdo de esta pestaña'],[b,'2027-01-11','60','monthly_card','Guardado por otra pestaña']]){await date(p).fill(d);await price(p).fill(n);await payment(p).selectOption(method);await reason(p).fill(m)}
  await b.getByRole('button',{name:'Guardar revisión',exact:true}).click();await b.getByText('Revisión guardada.',{exact:false}).filter({hasText:'Puedes salir'}).waitFor();assert.equal(writes,1)
  await save(a).click();await a.getByText('La solicitud ha cambiado',{exact:true}).waitFor();assert.equal(writes,1);assert.equal(attempts,2)
  await a.getByRole('button',{name:/Actualizar revisión/}).click();if(process.env.EXPECT_BASELINE==='1'){await a.getByText('Se ha cargado la revisión guardada más reciente.',{exact:false}).waitFor();assert.equal(await price(a).inputValue(),'60');assert.equal(await date(a).inputValue(),'2027-01-11');assert.equal(await payment(a).inputValue(),'monthly_card');assert.equal(writes,1);assert.equal(accepts,0);console.log('REPRODUCED',device,'stale tab lost its local 55 cash Jan15 and silently loaded 60 card Jan11; backend untouched');await session.close();continue;}const conflict=a.getByRole('alert').filter({hasText:'Hay otra versión de esta revisión'});await conflict.waitFor()
  const details=await conflict.innerText();for(const t of ['2027-01-15','2027-01-11','55','60','Efectivo','Tarjeta','Acuerdo de esta pestaña','Guardado por otra pestaña'])assert.ok(details.includes(t),t)
  assert.equal(await date(a).inputValue(),'2027-01-15');assert.equal(await price(a).inputValue(),'55');assert.equal(await accept(a).isDisabled(),true);assert.equal(await save(a).isDisabled(),true);assert.equal(await date(a).isDisabled(),true)
  assert.equal(await conflict.evaluate(e=>document.activeElement===e),true);assert.equal(refreshes,1);assert.equal(writes,1);assert.equal(accepts,0)
  await a.getByRole('button',{name:choice==='local'?'Conservar mis cambios':'Cargar revisión guardada y descartar mis cambios'}).click();await conflict.waitFor({state:'hidden'})
  assert.equal(await date(a).inputValue(),choice==='local'?'2027-01-15':'2027-01-11');assert.equal(await price(a).inputValue(),choice==='local'?'55':'60');assert.equal(await payment(a).inputValue(),choice==='local'?'cash':'monthly_card');assert.equal(await accept(a).isDisabled(),true);assert.equal(writes,1);assert.equal(attempts,2)
  if(choice==='local'){await save(a).click();await a.getByText('Revisión guardada.',{exact:false}).filter({hasText:'Puedes salir'}).waitFor();assert.equal(writes,2);assert.equal(server.review_draft.input.monthlyPrice,55);assert.equal(server.review_draft.input.paymentChoice,'cash')}else{assert.equal(server.review_draft.input.monthlyPrice,60)}
  assert.equal(accepts,0);assert.equal(unexpected,0);console.log('PASS',device,choice,'two tabs, preserved local, explicit comparison, no writes before choice, fresh revision only after manual save, 0 acceptance/network');await session.close()
 }
}
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
