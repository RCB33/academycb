// Exercise Checkout and the confirmation email with mocked providers, including webhook redelivery.
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
function load(file,mocks={}) {
  const m={exports:{}}
  const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  new Function('module','exports','require',out)(m,m.exports,n=>n==='server-only'?{}:mocks[n]||require(n))
  return m.exports
}
const id='11111111-1111-4111-8111-111111111111', token='22222222-2222-4222-8222-222222222222', attemptId='33333333-3333-4333-8333-333333333333'
const origin='https://www.academycostabrava.com'
const order={id,admin_revision:0,customer_name:'Familia QA',customer_email:'shop@example.invalid',total_amount:40,status:'pending',order_items:[
  {id:'a',quantity:2,price:20,size:'M',product_name:'Camiseta <QA>',variant_type:'size'}]}
const attempt={id:attemptId,amount_cents:4000,return_origin:origin,stripe_session_id:null,created_at:new Date().toISOString()}
const link={order_id:id,confirmation_provider_id:null,confirmation_started_at:new Date().toISOString()}
let mails=[],creates=0,sendAllowed=true,confirmed=null,session
const db={from(table){
  let update
  const q={select(){return q},eq(){return q},is(){return q},in(){return q},update(data){update=data;return q},
    single:async()=>({data:table==='orders'?order:link}),maybeSingle:async()=>({data:link}),
    then(resolve){if(table==='receipt_checkout_attempts')Object.assign(attempt,update);if(update?.confirmation_provider_id)Object.assign(link,update);return Promise.resolve({error:null}).then(resolve)}}
  return q
},rpc:async(name,args)=>{
  if(name==='confirm_store_checkout')return {data:confirmed}
  assert.equal(name,args.reserve_input?'prepare_store_checkout':'store_link_at_revision');assert.equal(args.order_input,id)
  if(args.reserve_input)assert.equal(args.token_input,token)
  return {data:{token,attempt:args.reserve_input?attempt:null}}
}}
const sessions={async create(params,opts){
  creates++;assert.equal(params.mode,'payment');assert.deepEqual(params.payment_method_types,['card']);assert.equal(params.customer_email,order.customer_email)
  assert.equal(opts.idempotencyKey,'store-'+attemptId);assert.equal(params.line_items[0].price_data.unit_amount,2000);assert.equal(params.line_items[0].quantity,2)
  assert.match(params.success_url,/pago\/tienda/);assert.match(params.cancel_url,/cancelado=1/)
  session={id:'cs_fixture',mode:'payment',livemode:true,status:'open',url:'https://checkout.stripe.com/fixture',currency:'eur',amount_total:4000,metadata:params.metadata,expires_at:Math.floor(Date.now()/1000)+3600}
  return session
},async retrieve(id){assert.equal(id,session.id);return session}}
const email=load('src/lib/store-order-email.ts',{'./communication-email':load('src/lib/communication-email.ts')})
const service=load('src/lib/store-checkout.ts',{'./supabase/admin':{createAdminClient:()=>db},'./stripe-availability':{stripeCheckoutMode:async()=>'live'},'./stripe-payments':{configuredStripe:()=>({stripe:{checkout:{sessions}}})},'./stripe-return-origin':{stripePaymentOrigin:()=>origin},'./store-order-email':email})
process.env.RESEND_API_KEY='mock'
global.fetch=async(url,input)=>{
  assert.equal(url,'https://api.resend.com/emails')
  if(!sendAllowed)return {ok:false,status:503}
  mails.push({body:JSON.parse(input.body),key:input.headers['Idempotency-Key']});return {ok:true,json:async()=>({id:'provider_fixture'})}
}
;(async()=>{
  await service.sendStoreLink(id)
  assert.equal(creates,0);assert.match(mails[0].body.html,/Pagar mi pedido con tarjeta/);assert.ok(mails[0].body.html.includes(token))
  assert.equal(await service.openStoreCheckout(token),'https://checkout.stripe.com/fixture')
  assert.equal(await service.openStoreCheckout(token),'https://checkout.stripe.com/fixture');assert.equal(creates,1)
  await service.confirmStoreEvent({id:'e0',type:'checkout.session.expired'},session);assert.equal(mails.length,1)
  confirmed=id;session.payment_status='paid'
  sendAllowed=false;await assert.rejects(service.confirmStoreEvent({id:'e1',type:'checkout.session.completed'},session))
  sendAllowed=true;await service.confirmStoreEvent({id:'e1',type:'checkout.session.completed'},session)
  await service.confirmStoreEvent({id:'e2',type:'checkout.session.async_payment_succeeded'},session)
  assert.equal(mails.length,2);const receipt=mails[1];assert.equal(receipt.key,'shop-paid-'+id)
  assert.deepEqual(receipt.body.to,[order.customer_email]);assert.match(receipt.body.html,/email-logo.png/);assert.match(receipt.body.html,/Camiseta &lt;QA&gt;/)
  assert.match(receipt.body.html,/Talla M · 2 × 20,00/);assert.match(receipt.body.html,/40,00/);assert.doesNotMatch(receipt.body.html,/Pagar mi pedido con tarjeta/)
  console.log('PASS guest checkout, item snapshots, existing order link, payment confirmation email, provider retry, webhook deduplication (mocks).')
})().catch(e=>{console.error(e);process.exitCode=1})
