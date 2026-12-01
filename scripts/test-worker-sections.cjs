const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
function load(path,mocks={}){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,n=>n==='server-only'?{}:mocks[n]||require(n));return m.exports}
const roles=load('src/lib/roles.ts')
assert.equal(roles.getRoleHome('section_manager'),'/equipo')
for(const path of ['/admin/dashboard','/admin/finanzas','/admin/crm/trabajadores','/admin/torneos'])assert.equal(roles.canAccessAdminPath('section_manager',path),false)
let role='section_manager',sections=['academy','tournaments'],enabled=true,calls=[],row={id:'11111111-1111-4111-8111-111111111111'},dbError=null
function from(table){const query={then(ok,bad){return Promise.resolve({data:table==='workers'?enabled?{access_sections:sections}:null:row,error:table==='tournament_sport_entries'?dbError:null}).then(ok,bad)}};for(const method of ['select','eq','neq','not','is','single','insert','update','upsert'])query[method]=(...args)=>{calls.push({table,method,args});return query};return query}
const admin={from},user={id:'22222222-2222-4222-8222-222222222222'}
const access=load('src/lib/worker-access.ts',{'@/lib/auth':{requireRole:async allowed=>{if(!allowed.includes(role))throw Error('denied');return {user,role}}},'@/lib/supabase/admin':{createAdminClient:()=>admin},'@/lib/roles':roles})
const actions=load('src/app/actions/worker-sport.ts',{'next/cache':{revalidatePath(){}},'@/lib/worker-access':access,'@/lib/worker-workspace':{getWorkerTournaments:async()=>[{id:'champions',status:'open'}]}})
const review={id:row.id,source:'event',status:'validated',team:'S10 A',note:'Revisión deportiva',documents_checked:true,approved_amount:0,updated_by:'forged'}
;(async()=>{
 assert.deepEqual((await access.requireWorkerAccess('academy')).sections,['academy','tournaments'])
 await assert.rejects(()=>access.requireWorkerAccess('campus'),/permiso/)
 enabled=false;await assert.rejects(()=>access.requireWorkerAccess(),/activo/);enabled=true
 role='guardian';await assert.rejects(()=>access.requireWorkerAccess('academy'),/denied/);role='section_manager'
 calls=[];assert.equal((await actions.saveSportReview(review)).success,true)
 const mutation=calls.find(c=>c.method==='upsert');assert.equal(mutation.table,'tournament_sport_entries');assert.equal(mutation.args[0].updated_by,user.id);assert.equal(mutation.args[0].approved_amount,undefined)
 assert.ok(!calls.some(c=>['payments','tournament_players'].includes(c.table)))
 for(const source of ['request','player','nomination'])assert.equal((await actions.saveSportReview({...review,source})).success,true)
 sections=['academy'];calls=[];assert.ok((await actions.saveSportReview(review)).error);assert.ok(!calls.some(c=>['insert','update','upsert'].includes(c.method)))
 sections=['tournaments'];assert.ok((await actions.nominateAcademyPlayer({child_id:row.id,tournament_key:'champions'})).error)
 sections=['academy','tournaments'];calls=[];assert.equal((await actions.nominateAcademyPlayer({child_id:row.id,tournament_key:'champions'})).success,true)
 assert.deepEqual(calls.filter(c=>c.method==='insert').map(c=>c.table),['tournament_sport_entries'])
 assert.ok((await actions.nominateAcademyPlayer({child_id:row.id,tournament_key:'forged'})).error)
 row=null;assert.ok((await actions.nominateAcademyPlayer({child_id:review.id,tournament_key:'champions'})).error);row={id:review.id}
 assert.ok((await actions.saveSportReview({...review,status:'confirmed'})).error)
 dbError={code:'23505'};assert.match((await actions.nominateAcademyPlayer({child_id:review.id,tournament_key:'champions'})).error,/ya está/);dbError=null
 role='admin';assert.equal((await access.requireWorkerAccess('campus')).sections.length,3)
 console.log('PASS: role routing, fresh worker/section checks, revoked/guardian denied, Academy+Torneos nomination gate, server actor, validation/duplicates, sporting writes isolated from payments.')
})().catch(e=>{console.error(e);process.exitCode=1})
