const assert=require('node:assert/strict')
const ts=require('typescript')
const fs=require('node:fs')
const receipt=crypto.randomUUID(),user=crypto.randomUUID(), id=crypto.randomUUID()
let role='guardian', busy=false, uploaded=null, fail=false, proof, reviewed
const db={
 async rpc(name,input){
   if(name==='family_report_status')return {data:[{payment_id:receipt,busy}]}
   if(name==='submit_family_payment_report'){
      assert.equal(input.receipt,receipt)
      assert.equal(input.amount_input,25.25)
      assert.equal(input.method_input,'bizum')
      assert.equal(input.proof_input,uploaded)
      assert(!('reporter_id' in input))
      proof=input.proof_input
      return fail?{error:{code:'P0001',message:'Ya hay un aviso'}}:{data:id}
   }
   assert.equal(name,'review_family_payment_report')
   reviewed=input
   return {data:'approved'}
 },
 from(table){
   assert.equal(table,'family_payment_reports')
   return {select(){return this},eq(k,v){assert.equal(v,id);return this},single:async()=>({data:{proof_path:proof}})}
 },
 storage:{from(bucket){
   assert.equal(bucket,'family-payment-reports')
   return {
     async upload(path,bytes,options){
       assert.ok(path.startsWith(user+'/'))
       assert.ok(!path.includes('original'))
       assert.equal(options.contentType,'application/pdf')
       assert.equal(options.upsert,false)
       uploaded=path;return {}
     },
     async remove(paths){assert.deepEqual(paths,[uploaded]);uploaded=null},
     async createSignedUrl(path,duration,opts){
       assert.equal(path,proof);assert.ok(duration<=120);assert.ok(opts.download)
       return {data:{signedUrl:'https://example.invalid/fixture'}}
     },
   }
 }}
}
const requireRole=async roles=>{
 if(!roles.includes(role)) throw Error('Forbidden')
 return {user:{id:user},supabase:db}
}
function load(file){
 const m={exports:{}}
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 new Function('module','exports','require',code)(m,m.exports,n=>{
  if(n==='next/cache')return {revalidatePath(){}}
  if(n==='@/lib/auth')return {requireRole,requireFinanceAccess:()=>requireRole(['finance','admin'])}
  if(n==='@/lib/supabase/admin')return {createAdminClient:()=>db}
  if(n.startsWith('@/'))return load('src/'+n.slice(2)+'.ts')
  return require(n)
 })
 return m.exports
}
;(async()=>{
 const actions=load('src/app/actions/payment-reports.ts')
 const form=new FormData()
 for(const [key,value] of Object.entries({receipt,version:'2026-12-01T10:00:00+00:00',date:'2026-12-01',amount:'25,25',method:'bizum',reporter_id:crypto.randomUUID()}))form.set(key,value)
 form.set('proof',new File(['fake'],'original.pdf'))
 assert.match((await actions.reportFamilyPayment(form)).error,/válido/)
 form.set('proof',new File(['%PDF-1.6 fixture'],'original.pdf'))
 busy=true
 assert.ok((await actions.reportFamilyPayment(form)).error)
 assert.equal(uploaded,null)
 busy=false;fail=true
 assert.ok((await actions.reportFamilyPayment(form)).error)
 assert.equal(uploaded,null)
 fail=false
 assert.ok((await actions.reportFamilyPayment(form)).success)
 assert.ok(uploaded.endsWith('.pdf'))
 await assert.rejects(actions.familyReportProof(id),/Forbidden/)
 await assert.rejects(actions.reviewFamilyPayment(form),/Forbidden/)
 role='admin'
 assert.ok((await actions.familyReportProof(id)).endsWith('fixture'))
 await assert.rejects(actions.reportFamilyPayment(form),/Forbidden/)
 form.set('id',id);form.set('decision','reject')
 assert.ok((await actions.reviewFamilyPayment(form)).error)
 form.set('note','Comprobar el justificante')
 assert.ok((await actions.reviewFamilyPayment(form)).success)
 assert.equal(reviewed.approve,false)
 assert.equal(reviewed.amount_input,null)
 form.set('decision','approve')
 assert.ok((await actions.reviewFamilyPayment(form)).success)
 assert.equal(reviewed.approve,true)
 assert.equal(reviewed.amount_input,25.25)
 console.log('PASS mock server actions, private proof, rollback cleanup, owner and reviewer separation, validated amounts')
})().catch(e=>{console.error(e);process.exitCode=1})
