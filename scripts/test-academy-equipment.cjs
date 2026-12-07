const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server')
const product={id:'08233f36-e02a-435d-a4f3-b853ccd21018',name:'Uniforme Entrenamiento Oficial Academy',price:65,sizes:['L','M','S','XL','XS'],size_guide_url:null}
const plan={id:'11111111-1111-4111-8111-111111111111',name:'Academia',description:'',sessions_per_week:1,price:75,enrollment_fee:30,season_start:'2026-09-15',season_end:'2027-05-31',is_active:true,updated_at:''}
const group={id:'22222222-2222-4222-8222-222222222222',name:'Grupo',schedule:'17:00',category_id:null,max_players:null,status:'active',updated_at:'',public_offer:{day:'Lunes',kind:'field',location:'Campo',birth_from:2010,birth_to:2022,published:true,note:'',order:0}}
const tables={teams:[group],membership_plans:[plan],store_products:product}
const db={from(table){const q={select(){return q},eq(){return q},not(){return q},order(){return q},maybeSingle(){return Promise.resolve({data:tables[table],error:null})},then(resolve,reject){return q.maybeSingle().then(resolve,reject)}};return q}}
const cache={};function load(file){file=path.resolve(file);if(cache[file])return cache[file];const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(m,m.exports,n=>{
 if(n==='server-only')return{}
 if(n==='@/lib/supabase/admin')return{createAdminClient:()=>db}
 if(n==='@/lib/stripe-availability')return{stripeCheckoutMode:async()=>null}
 if(n==='@/lib/i18n/client')return{useT:()=>s=>s}
 if(n==='@/components/portal/size-guide')return{SizeGuide:()=>null}
 if(n==='@/components/forms/form-draft')return{DraftInput:p=>React.createElement('input',p),DraftSelect:p=>React.createElement('select',p)}
 if(n.startsWith('@/'))return load('src/'+n.slice(2)+'.ts')
 return require(n)
 });return cache[file]=m.exports}
;(async()=>{
 const {academyEquipmentSelection,academyQuote}=load('src/lib/offering.ts')
 const input={equipment_ack:'yes',equipment_owns:'no',equipment_size:'XS',equipment_foot_size:'34.5'}
 const kit=academyEquipmentSelection(product,input)
 assert.equal(kit.size,'XS');assert.equal(kit.price,65);assert.equal(kit.foot_size,'34.5')
 assert.equal(academyEquipmentSelection(product,{...input,equipment_foot_size:'34,5'}).foot_size,'34.5');assert.equal(academyEquipmentSelection(product,{...input,equipment_foot_size:'34.0'}).foot_size,'34')
 for(const changes of [{equipment_ack:''},{equipment_owns:''},{equipment_size:''},{equipment_size:'XXL'},{equipment_foot_size:''},{equipment_foot_size:'0'},{equipment_foot_size:'34.7'},{equipment_foot_size:'Infinity'}])assert.throws(()=>academyEquipmentSelection(product,{...input,...changes}))
 assert.throws(()=>academyEquipmentSelection(null,input))
 const owned=academyEquipmentSelection(product,{...input,equipment_owns:'yes',equipment_size:'bogus',equipment_foot_size:'bogus'})
 assert.deepEqual(owned,{product_id:product.id,name:product.name,price:0,size:'',foot_size:'',owns:true,acknowledged:true})
 const {getAcademyOffer,academySelection}=load('src/lib/offering-server.ts')
 const offer=await getAcademyOffer()
 const selection={...input,plan_id:plan.id,group_id:group.id,start_date:'2027-01-16',plus:true,offer_version:offer.version,payment_choice:'monthly_card',equipment_price:0}
 const accepted=await academySelection(selection,'2016-01-01')
 assert.equal(accepted.quote.first_total,182.5);assert.equal(accepted.quote.equipment,65);assert.equal(accepted.quote.remaining[0].amount,75)
 await assert.rejects(()=>academySelection({...selection,equipment_ack:''},'2016-01-01'))
 assert.equal((await academySelection({...selection,equipment_owns:'yes'},'2016-01-01')).quote.first_total,117.5)
 product.price=70;await assert.rejects(()=>academySelection(selection,'2016-01-01'),/han cambiado/);product.price=65
 const {reviewedAcademyQuote,reviewedPaymentSchedule}=load('src/lib/academy-request-review.ts')
 const context={fee_exempt:false,plus_recorded:false,request:{academy_details:accepted}}
 const q=reviewedAcademyQuote(context,'2026-12-01',false,false,60)
 assert.equal(q.first_total,125);assert.equal(reviewedPaymentSchedule(q,'2026-12-01',[{month:'2026-12',paid_date:'2026-12-01'}],'2026-12-02').dueNow,65)
 const {AcademyEquipment}=load('src/app/(public)/inscripcion/academy-equipment.tsx')
 const html=renderToStaticMarkup(React.createElement(AcademyEquipment,{prefix:'player_0_',equipment:product,owns:false,onOwnsChange(){}}))
 assert.match(html,/required=""[^>]*name="player_0_equipment_ack"/)
 assert.match(html,/<option value="XS">XS<\/option><option value="S">S<\/option>/);assert.match(html,/name="player_0_equipment_size"/);assert.match(html,/name="player_0_equipment_foot_size"/);assert.match(html,/65.00/)
 const ownHtml=renderToStaticMarkup(React.createElement(AcademyEquipment,{prefix:'player_1_',equipment:product,owns:true,onOwnsChange(){}}))
 assert.doesNotMatch(ownHtml,/name="player_1_equipment_size"|name="player_1_equipment_foot_size"/);assert.match(ownHtml,/Secretaría comprobará/)
 assert.equal(academyQuote(plan,'2027-05-31',false,65).remaining.length,0)
 console.log('PASS mandatory acknowledgement, size/shoe validation, owned kit, authoritative price/stale offer, one-off amounts, reviewed cash, conditional required form fields. Mocks only.')
})().catch(e=>{console.error(e);process.exitCode=1})
