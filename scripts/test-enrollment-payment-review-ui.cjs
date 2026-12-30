const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server')
let index=0,overrides={}
function load(file){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(m,m.exports,n=>{
 if(n==='react')return {...React,useState:init=>React.useState(Object.hasOwn(overrides,index)?overrides[index++]:((index++),init))}
 if(n==='next/link')return {__esModule:true,default:({children,...p})=>React.createElement('a',p,children)}
 if(n.startsWith('@/app/actions/'))return new Proxy({},{get:()=>()=>{throw Error('Rendering must never accept or send email')}})
 if(n.startsWith('@/'))return load(path.resolve('src',n.slice(2))+'.ts')
 return require(n)
});return m.exports}
const {AcademyRequestReview}=load('src/components/management/academy-request-review.tsx')
const context={revision:'a'.repeat(32),child_id:null,fee_exempt:false,plus_recorded:false,request:{id:'qa',child_name:'QA',guardian_name:'QA',email:'qa@example.invalid',phone:'000',status:'new',notes:null,academy_details:{start_date:'2026-12-01',payment_choice:'monthly_card',plan:{name:'Academia',price:75,enrollment_fee:30,season_start:'2026-09-15',season_end:'2027-05-31'},groups:[],quote:{plus:50}}}}
function render(values={}){index=0;overrides=values;return renderToStaticMarkup(React.createElement(AcademyRequestReview,{context}))}
const initial=render();assert.match(initial,/Cuota mensual acordada/);assert.match(initial,/Forma de pago de las cuotas pendientes/);assert.match(initial,/Mensualidades ya pagadas en efectivo/);assert.match(initial,/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
const checked={4:false,5:false,9:[{month:'2026-12',paid_date:'2026-12-01'}],10:true}
const paid=render(checked);assert.match(paid,/Pagado en efectivo/);assert.match(paid,/Sin cargo ahora/);assert.match(paid,/1 de enero de 2027/);assert.doesNotMatch(paid,/<button[^>]*disabled=""[^>]*>Aceptar plaza/);assert.doesNotMatch(paid,/Revisión de pagos anteriores obligatoria/)
const missingDate=render({...checked,9:[{month:'2026-12',paid_date:''}]});assert.match(missingDate,/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
const newPrice=render({...checked,6:'60',8:'Descuento acordado'});assert.match(newPrice,/60,00/)
const missingReason=render({...checked,6:'60'});assert.match(missingReason,/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
context.request.academy_details.equipment={name:'Uniforme Academy',price:65,size:'S',foot_size:'34.5',owns:false,acknowledged:true}
const pendingKit=render(checked);assert.match(pendingKit,/Número de pie/);assert.match(pendingKit,/65,00/);assert.match(pendingKit,/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
const checkedKit=render({...checked,15:true});assert.doesNotMatch(checkedKit,/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
context.request.academy_details.equipment={...context.request.academy_details.equipment,price:0,owns:true,size:'',foot_size:''}
const ownsKit=render(checked);assert.match(ownsKit,/declara que ya la tiene/);assert.match(ownsKit,/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
assert.doesNotMatch(render({...checked,15:true}),/<button[^>]*disabled=""[^>]*>Aceptar plaza/)
console.log('PASS review UI: prices/payment method, cash month/date, January start, no initial charge, explicit confirmation and disabled acceptance for incomplete review. SSR only.')
// Original screenshot case: a pending request saved at 75% is recomputed at review time.
context.request.academy_details.start_date='2027-01-08';context.request.academy_details.quote={plus:0,percent:75,first_month:56.25,first_total:151.25};context.request.academy_details.payment_choice='cash';context.request.academy_details.equipment={owns:false,price:65,name:'Equipación',size:'XS',foot_size:'28'};
const jan=render();assert.match(jan,/100 %/);assert.match(jan,/170,00/);assert.doesNotMatch(jan,/151,25/);assert.match(jan,/8 de enero de 2027/);assert.match(jan,/1 de febrero de 2027/);assert.match(jan,/recuperación de festivos/);
console.log('PASS fixture screenshot: existing unaccepted 75% quote → 100% / €170, date unchanged.')
context.review_draft={saved_at:'2026-12-29T15:00:00Z',input:{startDate:'2027-01-11',monthlyPrice:60,paymentChoice:'monthly_card',priceReason:'Descuento acordado',paidMonths:[],chargeEnrollment:false,chargePlus:false}}
const restored=render();assert.match(restored,/Guardar revisión/);assert.match(restored,/Hay una revisión guardada/);assert.match(restored,/Descuento acordado/);assert.match(restored,/11 de enero de 2027/);assert.match(restored,/110,00/);assert.match(restored,/<button[^>]*disabled=""[^>]*>Aceptar plaza/);assert.doesNotMatch(restored,/<button[^>]*disabled=""[^>]*>Guardar revisión/)
console.log('PASS saved draft restored after reopen; preview €110, no acceptance without reconfirmation.')
