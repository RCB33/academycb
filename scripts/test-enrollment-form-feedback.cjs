const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')
const realFormData = global.FormData
let slots = [], cursor = 0, posts = [], clears = 0, response
const hooks = {
 useState(v) { const i=cursor++; if(!(i in slots))slots[i]=typeof v==='function'?v():v;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v] },
 useRef(v) { const i=cursor++;if(!(i in slots))slots[i]={current:v};return slots[i] }, useEffect() {},
}
const cache={}
function load(file) { if(cache[file])return cache[file];const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,n=>{
 if(n==='zod')return require(n)
 if(n==='react')return hooks
 if(n==='react/jsx-runtime')return require(n)
 if(n==='next/navigation')return{useRouter:()=>({})}
 if(n==='@/lib/i18n/client')return{useT:()=>x=>x}
 if(n==='@/components/forms/form-draft')return{FormDraft:'draft',useDraftState:(_key,v)=>hooks.useState(v),useFormDraft:()=>({clear(){clears++},ready(){return true}})}
 if(n==='@/lib/form-validation')return load('src/lib/form-validation.ts')
 if(n==='@/lib/combined-enrollment')return{combinedFormData:fd=>Object.fromEntries(fd),combinedQuote:()=>({})}
 return new Proxy({}, {get:(_t,k)=>String(k)})
 });return cache[file]=m.exports }
function find(node,p){if(!node||typeof node!=='object')return null;if(p(node))return node;for(const c of [node.props?.children].flat(Infinity)){const r=find(c,p);if(r)return r}return null}
const Form=load('src/app/(public)/inscripcion/enrollment-form.tsx').default
let props={academyOffer:{},campuses:[],tournaments:{},initialService:'academy',initialActivityId:''}
function render(){cursor=0;const wrapper=Form(props);return wrapper.props.children.type(wrapper.props.children.props)}
const validator=load('src/lib/form-validation.ts')
function field(label,valid=false,player='Jugador 1') {return{willValidate:true,validity:{valid},validationMessage:'Completa este campo.',getAttribute:()=>label,closest:()=>({getAttribute:()=>player}),focus(o){this.focused=o},scrollIntoView(o){this.scrolled=o}}}
;(async()=>{
 // Browsers accept local email domains and whitespace-only text, the enrollment API does not.
 for(const [name,value,expected] of [
   ['email','tutor@example','Escribe un correo electrónico válido.'],
   ['email','tutor+dos@example.invalid',null],
   ['guardian_name',' A ','Indica el nombre completo del tutor/a.'],
   ['player_3_child_name','  ','Indica el nombre completo del jugador.'],
   ['player_3_child_name','Ál',null],
   ['guardian_name','x'.repeat(121),'Indica el nombre completo del tutor/a.'],
 ]) {
   const el={...field('Campo',true,'Jugador 4'),name,value,type:name==='email'?'email':'text'}
   const result=validator.invalidFormFields({elements:[el]})
   assert.equal(result[0]?.message??null,expected)
   if(expected)assert.equal(result[0].field,el)
 }
 const samples=[
  ['text','INPUT','valueMissing','Completa este campo.'],
  ['select-one','SELECT','valueMissing','Selecciona una opción.'],
  ['checkbox','INPUT','valueMissing','Marca esta casilla para continuar.'],
  ['email','INPUT','typeMismatch','Escribe un correo electrónico válido.']
 ]
 for(const [type,tagName,flag,expected] of samples) {
  const element={...field('Campo'),type,tagName,validity:{valid:false,[flag]:true},validationMessage:'English browser warning including private input'}
  assert.equal(validator.invalidFormFields({elements:[element]})[0].message,expected)
  for(const lang of ['ca','en']) assert.ok(JSON.parse(fs.readFileSync('src/lib/i18n/'+lang+'.json','utf8'))[expected])
 }
 for (const message of ['Selecciona al menos una actividad.', 'Selecciona al menos una semana de Campus.', 'Selecciona al menos un torneo.']) {
  const box={...field('First',true,'Jugador 2'),type:'checkbox',dataset:{choiceError:message}}
  const form={elements:[field('Other player',true),box,field('Option B',true)]}
  assert.deepEqual(validator.invalidFormFields(form),[{field:box,label:'Jugador 2',message}])
  for(const lang of ['ca','en']) assert.ok(JSON.parse(fs.readFileSync('src/lib/i18n/'+lang+'.json','utf8'))[message])
  box.willValidate=false;assert.deepEqual(validator.invalidFormFields(form),[])
  box.willValidate=true;delete box.dataset.choiceError;assert.deepEqual(validator.invalidFormFields(form),[])
 }
 const birth=field('Día de nacimiento'),date=field('Fecha de incorporación'),hidden=field('hidden');hidden.willValidate=false
 const form={elements:[birth,date,hidden],fd:new realFormData(),querySelector:()=>null};form.fd.set('child_name','Fixture')
 const fields=validator.invalidFormFields(form);assert.equal(fields.length,2);assert.equal(fields[0].label,'Jugador 1 · Día de nacimiento')
 validator.focusInvalidField(birth);assert.equal(birth.focused.preventScroll,true);assert.equal(birth.scrolled.block,'center')
 global.FormData=function(f){if(f.fail)throw Error('Serialization failed');return f.fd}
 global.fetch=async(_url,options)=>{posts.push(JSON.parse(options.body));return await response}
 let tree=render(),submit=find(tree,n=>n.type==='form').props.onSubmit
 assert.equal(find(tree,n=>n.type==='form').props.noValidate,true,'Always reach visible validation before network')
 await submit({preventDefault(){},currentTarget:form});tree=render();assert.equal(posts.length,0);assert(find(tree,n=>n.props?.role==='alert'),'Persistent summary is rendered')
 birth.validity.valid=true;date.validity.valid=true
 const phone={...field('Teléfono',true,''),type:'tel',name:'phone',value:'123'}
 form.elements.push(phone)
 await submit({preventDefault(){},currentTarget:form})
 assert.equal(posts.length,0)
 assert.equal(validator.invalidFormFields(form)[0].message,'Indica un teléfono válido.')
 phone.value=' +34 600 000 000 '
 assert.equal(validator.invalidFormFields(form).length,0)
 const verify=field('Email',true),originalFetch=global.fetch
 form.querySelector=s=>s==='a[data-verify-email]'?verify:null
 let verified=false
 global.fetch=async(url,options)=>url==='/api/enrollment/session'?{ok:true,json:async()=>({verified})}:originalFetch(url,options)
 await submit({preventDefault(){},currentTarget:form})
 const hint=find(render(),n=>n.props?.className==='text-left underline underline-offset-2')
 assert(hint);hint.props.onClick()
 assert(verify.focused.preventScroll);assert.equal(posts.length,0);assert.equal(clears,0)
 verified=true // another tab verified after the first submit
 let resolve;response=new Promise(r=>resolve=r);submit=find(tree,n=>n.type==='form').props.onSubmit
 const first=submit({preventDefault(){},currentTarget:form});const second=submit({preventDefault(){},currentTarget:form});await new Promise(setImmediate);assert.equal(posts.length,1,'Double tap is locked before rerender')
 resolve({json:async()=>({success:false,error:'Revisa el grupo.'})});await Promise.all([first,second]);tree=render();assert.equal(clears,0);assert(find(tree,n=>n.props?.role==='alert'&&n.props.children==='Revisa el grupo.'))
 form.fail=true;await find(tree,n=>n.type==='form').props.onSubmit({preventDefault(){},currentTarget:form});tree=render();assert.equal(find(tree,n=>n.props?.type==='submit').props.disabled,false,'Preparation failure releases button');assert.equal(posts.length,1)
 form.fail=false;response=Promise.resolve({json:async()=>({success:true,message:'Solicitud de prueba recibida'})});await find(tree,n=>n.type==='form').props.onSubmit({preventDefault(){},currentTarget:form});tree=render();assert.equal(clears,1);assert(!find(tree,n=>n.type==='form'));assert(find(tree,n=>n.props?.role==='status'))
 console.log('PASS: persistent required-field feedback, birth/date controls, disabled fields excluded, field focus below header, double taps, server errors, preparation failure, preserved draft and visible success. No network.')
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{global.FormData=realFormData})
