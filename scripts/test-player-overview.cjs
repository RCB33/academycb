const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript')
const cache=new Map()
function load(file,mocks={}){if(cache.has(file)&&!Object.keys(mocks).length)return cache.get(file);const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(m,m.exports,n=>n==='server-only'?{}:mocks[n]||(n.startsWith('.')?load(path.resolve(path.dirname(file),n)+'.ts'):n.startsWith('@/')?load(path.resolve('src',n.slice(2))+'.ts'):require(n)));if(!Object.keys(mocks).length)cache.set(file,m.exports);return m.exports}
const {buildPlayerOverview,overviewStripe,overviewMonth}=load('src/lib/player-overview.ts')
const child={id:'a',full_name:'Álex',birth_date:'2016-01-15',birth_year:2016,category:'S11',team:'Martes',club_name:'Club',club_category:'S11',club_division:'Primera',guardians:[{name:'Tutor',email:'qa@example.invalid',phone:'600000000',primary:true}]}
const member={id:'m',child_id:'a',status:'active',start_date:'2026-11-01',end_date:'2027-06-30',monthly_price:75,agreed_payment_method:'cash',payment_method:'cash',history_review_required:false,history_reviewed_at:null,name:'Un día',frequency:'mensual',plus:50}
const receipt={id:'r',child_id:'a',ref_id:'m',type:'academy',concept_code:'monthly',amount:75,status:'pending',method:null,description:'Cuota diciembre',due_date:'2026-12-01',covered_month:'2026-12',paid_at:null,manual_receipt_allocations:[]}
const attempt={state:'active',billing_status:'active',hasSubscription:true}
const billing={id:'b',child_id:'a',mode:'live',kind:'subscription',state:'active',expires_at:'2026-12-31T00:00:00Z',paymentIds:['r'],attempts:[attempt]}
const now='2026-12-02T12:00:00Z'
const run=(input={})=>buildPlayerOverview({children:[child],memberships:[member],payments:[receipt],activities:[],requests:[],billing:[],contracts:[],...input},'2026-12','2026-12-02',now)
;(async()=>{
 const partial={...receipt,manual_receipt_allocations:[{amount:30,paid_date:'2026-11-30',method:'cash',voided_at:null},{amount:20,paid_date:'2026-12-01',method:'cash',voided_at:'2026-12-02'}]}
 const data=run({payments:[partial,{...receipt,id:'future',due_date:'2027-01-01',covered_month:'2027-01'},{...receipt,id:'undated',amount:10,due_date:null,covered_month:null},{...receipt,id:'cancelled',status:'cancelled',amount:500},{...receipt,id:'refunded',status:'refunded',amount:300}]})
 const r=data.rows[0];assert.equal(r.due,45);assert.equal(r.monthTotal,75);assert.equal(r.monthPaid,30);assert.equal(r.monthPending,45);assert.equal(r.future,75);assert.equal(r.undated,10);assert.equal(r.nextDate,'2027-01-01');assert.equal(r.state,'due');assert.equal(r.lastPayment.amount,30);assert.equal(r.plans[0].plus,50)
 const paid=run({payments:[{...receipt,status:'paid',method:'stripe',paid_at:'2026-12-01'}]}).rows[0];assert.equal(paid.state,'current');assert.equal(paid.monthPaid,75);assert.equal(paid.due,0);assert.equal(paid.stripe.state,'none')
 const zero=run({payments:[{...receipt,amount:0}]}).rows[0];assert.equal(zero.monthTotal,0);assert.equal(zero.state,'current')
 const missing=run({payments:[]}).rows[0];assert.equal(missing.state,'review');assert.ok(missing.flags.some(f=>f.label==='Cuota del mes sin recibo'))
 const empty=run({payments:[],memberships:[]}).rows[0];assert.equal(empty.state,'empty');assert.equal(empty.sections.length,0)
 const review=run({memberships:[{...member,history_review_required:true}],payments:[partial]}).rows[0];assert.equal(review.due,0);assert.equal(review.reviewAmount,45);assert.equal(review.state,'review')
 const annual=run({payments:[],memberships:[{...member,frequency:'anual'}]}).rows[0];assert.ok(!annual.flags.some(f=>f.label==='Cuota del mes sin recibo'))
 assert.equal(overviewStripe('a',[receipt],[member],[billing],[],now).state,'automatic')
 assert.equal(overviewStripe('a',[receipt],[member],[{...billing,mode:'test'}],[],now).state,'none')
 assert.equal(overviewStripe('a',[receipt],[member],[{...billing,kind:'payment'}],[],now).state,'none')
 assert.equal(overviewStripe('a',[receipt],[member],[{...billing,attempts:[{...attempt,hasSubscription:false}]}],[],now).state,'pending')
 assert.equal(overviewStripe('a',[receipt],[member],[{...billing,attempts:[{...attempt,billing_status:'attention'}]}],[],now).state,'attention')
 assert.equal(overviewStripe('a',[receipt],[{...member,agreed_payment_method:'stripe'}],[],[],now).state,'pending')
 assert.equal(overviewStripe('sibling',[{...receipt,child_id:'sibling'}],[],[billing],[],now).state,'automatic')
 assert.equal(overviewStripe('other',[],[],[billing],[],now).state,'none')
 const requested={id:'q',childId:'a',section:'Torneos',name:'Torneo',status:'requested',href:'/admin/torneos/inscripciones?request=q'}
 const requests=run({requests:[requested,{...requested,id:'unlinked',childId:null}],payments:[receipt,{...receipt,id:'noplayer',child_id:null}]} )
 assert.deepEqual(requests.rows[0].sections,['Academia']);assert.equal(requests.rows[0].requests.length,1);assert.equal(requests.unlinkedRequests,1);assert.equal(requests.unlinkedPayments,1)
 const noContact=run({children:[{...child,birth_date:null,guardians:[]}]}).rows[0];assert.ok(noContact.flags.some(f=>f.label==='Sin tutor vinculado'));assert.ok(noContact.flags.some(f=>f.label==='Falta fecha de nacimiento'))
 assert.equal(overviewMonth('2026-13','2026-12-02'),'2026-12');assert.equal(overviewMonth('2027-01','2026-12-02'),'2027-01')
 let reads=0
 const dal=load('src/lib/player-overview-data.ts',{'@/lib/auth':{requireAdmin:async()=>{throw Error('denied')}},'@/lib/admin-read-all':{adminReadAll:()=>{reads++;throw Error('must not read')}}})
 await assert.rejects(()=>dal.getPlayerOverview());assert.equal(reads,0)
 console.log('PASS: partial/voided payments, future vs due balances, cancelled/refunded receipts, historical review, no-receipt vs zero, monthly gaps, Stripe authorization vs intention and one-offs, family billing links, pending requests vs actual places, missing contacts, month validation and admin guard.')
})().catch(error=>{console.error(error);process.exitCode=1})
