const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
function load(path,mocks={}){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,n=>n==='server-only'?{}:mocks[n]||require(n));return m.exports}
let allowed=true,rpcError=null,rpcData=null,calls=[]
const actor='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222'
const access={requireWorkerAccess:async section=>{assert.equal(section,'campus');if(!allowed)throw Error('denied');return {user:{id:actor},admin:{rpc:async(name,args)=>{calls.push({name,args});return {error:rpcError,data:rpcData}}}}}}
const actions=load('src/app/actions/worker-campus.ts',{'next/cache':{revalidatePath(){}},'@/lib/worker-access':access})
const values={id,status:'validated',group_name:' S10 ',note:'Revisado',documents_checked:true,actor_input:'forged',amount:0}
const requests=[{id,service:'campus',child_name:'QA Alba',birth_date:'2016-01-15',guardian_name:'QA Tutor',phone:'000000000',email:'qa@example.invalid',status:'new',activity_name:'Campus de prueba',created_at:'2026-12-01',campus_details:{weeks:['1'],team:'QA Club',allergies:'Ninguna',medical_consent:'Sí',image_consent:'No',quoted_amount:197,payment_choice:'cash',program_snapshot:{price:197},health_card:'private health id'}}]
const review={request_id:id,status:'validated',group_name:'S10',note:'Revisado',documents_checked:true,updated_at:'2026-12-01'}
const queries=[];function from(table){const q={then(resolve){return Promise.resolve({data:table==='enrollment_requests'?requests:table==='campus_request_reviews'?[review]:[],error:null}).then(resolve)}};for(const m of ['select','eq','order','range'])q[m]=(...args)=>{queries.push([table,m,...args]);return q};return q}
const dal=load('src/lib/campus-worker.ts',{'@/lib/worker-access':{requireWorkerAccess:async section=>{assert.equal(section,'campus');if(!allowed)throw Error('denied');return {admin:{from}}}},'@/lib/offering':load('src/lib/offering.ts'),'@/lib/admin-read-all':{adminReadAll:async page=>page(0,499)}})
;(async()=>{
 assert.equal((await actions.saveCampusRequestReview(values)).success,true);assert.equal(calls[0].name,'review_worker_campus_request');assert.equal(calls[0].args.actor_input,actor);assert.equal(calls[0].args.group_input,'S10');assert.equal(calls[0].args.amount,undefined)
 allowed=false;calls=[];assert.ok((await actions.saveCampusRequestReview(values)).error);assert.equal(calls.length,0);await assert.rejects(()=>dal.getWorkerCampusRequests());allowed=true
 assert.ok((await actions.saveCampusRequestReview({...values,status:'paid'})).error);assert.ok((await actions.saveCampusRequestReview({...values,id:'bad'})).error)
 rpcError={message:'private SQL error'};assert.ok(!(await actions.saveCampusRequestReview(values)).error.includes('private SQL'))
 const phoneInput={id,expectedPhone:'611000001',confirmedPhone:'611000002',verified:true,actor_input:'forged'}
 rpcError=null;rpcData='matched';calls=[]
 assert.equal((await actions.correctCampusRequestPhone(phoneInput)).success,true)
 assert.deepEqual(calls,[{name:'correct_campus_request_phone',args:{actor_input:actor,request_input:id,expected_phone_input:'611000001',confirmed_phone_input:'611000002'}}])
 calls=[];assert.ok((await actions.correctCampusRequestPhone({...phoneInput,verified:false})).error);assert.equal(calls.length,0)
 allowed=false;assert.ok((await actions.correctCampusRequestPhone(phoneInput)).error);assert.equal(calls.length,0);allowed=true
 rpcData='review_guardian_phone';assert.match((await actions.correctCampusRequestPhone(phoneInput)).error,/Editar tutor/)
 const rows=await dal.getWorkerCampusRequests();assert.equal(rows.length,1);assert.equal(rows[0].review.status,'validated');assert.deepEqual(rows[0].weeks,['1']);for(const key of ['quoted_amount','payment_choice','program_snapshot','health_card','private health id'])assert.ok(!JSON.stringify(rows).includes(key))
 assert.ok(queries.some(q=>q[0]==='enrollment_requests'&&q[1]==='eq'&&q[2]==='service'&&q[3]==='campus'))
 requests[0].status='lost';assert.equal((await dal.getWorkerCampusRequests())[0].closed,true)
 console.log('PASS: Campus-only authorization; no forged actor/amount; DTO excludes finance and health identifiers; validation and closed-request display; no email or payment calls.')
})().catch(e=>{console.error(e);process.exitCode=1})
