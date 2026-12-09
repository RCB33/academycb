const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
function load(path,mocks={}){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(m,m.exports,n=>mocks[n]||require(n));return m.exports}
const id='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222'
let allowed=true,rpcError=null,emailError=false,calls=[]
const admin={rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{child:id,already_accepted:false},error:rpcError}},from:()=>{const q={select(){return q},update(){return q},eq(){return q},single:async()=>({data:{email:'qa@example.invalid',campus_details:{},tournament_details:{}}}),then:resolve=>Promise.resolve({error:null}).then(resolve)};return q}}
const {acceptSectionRegistration:accept}=load('src/app/actions/section-acceptance.ts',{
 'next/cache':{revalidatePath(){}},'@/lib/worker-access':{requireWorkerAccess:async section=>{calls.push(['section',section]);if(!allowed)throw Error('denied');return {user:{id:actor},admin}}},
 '@/lib/enrollment-onboarding':{onboardAcceptedFamily:async()=>{calls.push(['onboard']);return {status:'existing'}}},
 '@/lib/registration-email':{deliverRegistrationEmails:async(...a)=>{calls.push(['email',...a]);if(emailError)throw Error('provider failed')}},
})
const value={id,kind:'event',amount:195,expected_amount:220,reviewed:true,note:'Solo pantalón y medias',deadline:'2026-12-10',selections:['231','champions','costa-brava'],actor_input:'forged',contacts:{name:'Tutor QA',email:'qa@example.invalid',email2:'',phone:'611000111',phone2:'',confirmed:true,otherFamily:false,revision:'a'.repeat(32)}}
;(async()=>{
 assert.equal((await accept(value)).success,true);assert.equal(calls.find(c=>c[0]==='rpc')[2].actor_input,actor);assert.deepEqual(calls.find(c=>c[0]==='email'),['email','event',id]);assert.ok(!calls.some(c=>c[0]==='onboard'))
 calls=[];allowed=false;assert.ok((await accept(value)).error);assert.ok(!calls.some(c=>['rpc','email'].includes(c[0])));allowed=true
 calls=[];rpcError={message:'Solicitud cerrada'};assert.ok((await accept(value)).error);assert.ok(!calls.some(c=>c[0]==='email'));rpcError=null
 assert.ok((await accept({...value,reviewed:false})).error);assert.ok((await accept({...value,amount:Infinity})).error)
 calls=[];assert.equal((await accept({...value,kind:'campus',campus_id:id})).success,true);assert.equal(calls[0][1],'campus');assert.ok(calls.some(c=>c[0]==='onboard'));assert.deepEqual(calls.find(c=>c[0]==='email'),['email','enrollment',id])
 calls=[];assert.equal((await accept({...value,kind:'campus',contacts:{...value.contacts,email:'alternativo@example.invalid'}})).success,true);assert.ok(!calls.some(c=>c[0]==='onboard'))
 emailError=true;const partial=await accept(value);assert.equal(partial.success,true);assert.match(partial.message,/ya está aceptada/)
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server')
 const {SectionAcceptanceForm:Form}=load('src/components/section-acceptance-form.tsx',{'@/components/section-contact-fields':{SectionContactFields:()=>null},'next/navigation':{useRouter:()=>({refresh(){}})},'@/app/actions/section-acceptance':{acceptSectionRegistration:accept}})
 const review={kind:'event',status:'requested',amount:220,breakdown:'165 € + 55 €'}
 const html=renderToStaticMarkup(React.createElement(Form,{id,review,tournaments:[{id:'231',name:'QA Cup'}]}))
 assert.match(html,/Aceptar plaza y enviar confirmación/);assert.match(html,/name="deadline"/);assert.match(html,/name="reviewed"/)
 const done=renderToStaticMarkup(React.createElement(Form,{id,review:{...review,status:'awaiting_payment'}}))
 assert.match(done,/Plaza aceptada/);assert.doesNotMatch(done,/<form/)
 console.log('PASS: authenticated actor and section, validation, no email on rejected acceptance, honest post-commit failure, final UI state. No network or real emails.')
})().catch(e=>{console.error(e);process.exitCode=1})
