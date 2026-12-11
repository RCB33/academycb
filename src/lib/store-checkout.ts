import 'server-only'
import type Stripe from 'stripe'
import { z } from 'zod'
import { createAdminClient } from './supabase/admin'
import { stripeCheckoutMode } from './stripe-availability'
import { configuredStripe } from './stripe-payments'
import { stripePaymentOrigin } from './stripe-return-origin'
import { storeOrderEmail, type StoreOrder } from './store-order-email'

const fields = 'id,admin_revision,customer_name,customer_email,total_amount,status,order_items(id,product_name,variant_type,size,quantity,price)'
const unavailable = 'El pedido necesita revisión. Comprueba en Finanzas si el recibo ya está pagado, tiene abonos o está vinculado a otro cobro.'
export async function readStoreOrder(id:string):Promise<StoreOrder> {
  const {data,error}=await createAdminClient().from('orders').select(fields).eq('id',id).single()
  if(error || !data) throw Error('Pedido no disponible.')
  return data
}
async function prepare(id:string,token:string|null,revision?:number) {
  const mode=await stripeCheckoutMode()
  if(!mode) throw Error('El pago con tarjeta no está disponible en este momento.')
  const origin=stripePaymentOrigin(mode==='live'?'https://www.academycostabrava.com':`https://${process.env.VERCEL_URL}`,mode,process.env.VERCEL_URL)
  const db=createAdminClient()
  const common={order_input:id,mode_input:mode,origin_input:origin}
  const {data,error}=revision===undefined
    ?await db.rpc('prepare_store_checkout',{...common,token_input:token,reserve_input:token!==null})
    :await db.rpc('store_link_at_revision',{...common,revision_input:revision})
  if(error||!data) throw Error(unavailable)
  return {mode,origin,token:String(data.token),attempt:data.attempt as StoreAttempt|null}
}
type StoreAttempt={id:string;amount_cents:number;return_origin:string;stripe_session_id:string|null;created_at:string}
export async function storeLinkForOrder(orderId:string,revision:number) {
  const {origin,token,mode}=await prepare(orderId,null,revision)
  return {url:`${origin}/pago/tienda/${token}`,token,mode}
}
export async function orderForStoreToken(token:string) {
  if(!z.uuid().safeParse(token).success)return null
  const {data,error}=await createAdminClient().from('store_payment_links').select('order_id').eq('token',token).maybeSingle()
  if(error)throw Error('No se pudo consultar el pedido.')
  return data?.order_id as string|undefined
}
export async function openStoreCheckout(token:string) {
  const id=await orderForStoreToken(token)
  if(!id)throw Error('El enlace del pedido no es válido.')
  const db=createAdminClient()
  const order=await readStoreOrder(id)
  const {stripe}=configuredStripe()
  for(let turn=0;turn<2;turn++){
    const {attempt:a,mode}=await prepare(id,token)
    if(!a)throw Error(unavailable)
    const resultUrl=`${a.return_origin}/pago/tienda/${token}`
    let session:Stripe.Checkout.Session
    if(a.stripe_session_id) session=await stripe.checkout.sessions.retrieve(a.stripe_session_id)
    else {
      const metadata={purpose:'academy_store',academy_attempt_id:a.id}
      const created=Math.floor(Date.parse(a.created_at)/1000)
      if(Date.now()/1000-created>23*3600){
        // A previous Stripe call might have succeeded before its response was lost.
        // Recover by metadata before retiring an unbound attempt outside the idempotency window.
        let recovered:Stripe.Checkout.Session|undefined
        for await(const candidate of stripe.checkout.sessions.list({created:{gte:created-60,lte:created+24*3600},limit:100})){
          if(candidate.metadata?.purpose===metadata.purpose&&candidate.metadata.academy_attempt_id===a.id){recovered=candidate;break}
        }
        if(!recovered){
          // Allow any in-flight call and its network retries to settle before rotating the key.
          if(Date.now()/1000-created<24*3600)throw Error('Sesión de pago pendiente de comprobar.')
          const {error}=await db.from('receipt_checkout_attempts').update({state:'expired'}).eq('id',a.id).is('stripe_session_id',null).eq('state','creating')
          if(error)throw Error(unavailable)
          continue
        }
        session=recovered
      } else {
        session=await stripe.checkout.sessions.create({
          mode:'payment',locale:'es',payment_method_types:['card'],customer_email:order.customer_email,
          metadata,payment_intent_data:{metadata},
          line_items:[...order.order_items].sort((x,y)=>x.id.localeCompare(y.id)).map(i=>({quantity:i.quantity,price_data:{currency:'eur',unit_amount:Math.round(i.price*100),
            product_data:{name:[i.product_name,i.size&&`${i.variant_type==='color'?'Color':'Talla'} ${i.size}`].filter(Boolean).join(' · ').slice(0,200)}}})),
          success_url:resultUrl+'?vuelta=1',cancel_url:resultUrl+'?cancelado=1',
        },{idempotencyKey:'store-'+a.id})
      }
    }
    if(session.mode!=='payment'||session.metadata?.academy_attempt_id!==a.id||session.metadata?.purpose!=='academy_store'||session.livemode!==(mode==='live')||session.currency!=='eur'||session.amount_total!==Number(a.amount_cents))throw Error(unavailable)
    const {error}=await db.from('receipt_checkout_attempts').update({stripe_session_id:session.id,state:session.status==='expired'?'expired':'open',expires_at:new Date(session.expires_at*1000).toISOString()}).eq('id',a.id).in('state',['creating','open'])
    if(error)throw Error('No se pudo confirmar la sesión. Puedes volver a intentarlo con el mismo pedido.')
    if(session.status==='expired') continue
    if(session.status==='complete')return resultUrl+'?vuelta=1'
    if(!session.url?.startsWith('https://checkout.stripe.com/'))throw Error('Stripe todavía no ha abierto la sesión.')
    return session.url
  }
  throw Error('Vuelve a abrir el enlace para continuar con el pedido.')
}

async function sendOrderEmail(order:StoreOrder,key:string,link?:string) {
  if(!process.env.RESEND_API_KEY)throw Error('El servicio de correo no está disponible.')
  const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),headers:{
    Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':key,
  },body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL||'Academy Costa Brava <info@academycostabrava.com>',to:[order.customer_email],
    reply_to:'costabravaacademy@gmail.com',...storeOrderEmail(order,link)})})
  if(!response.ok)throw Error('El proveedor no ha confirmado el envío del correo.')
  const sent=await response.json()
  if(typeof sent.id!=='string')throw Error('Envío pendiente de confirmar.')
  return sent.id as string
}
export async function sendStoreLink(orderId:string,expectedRevision?:number) {
  const order=await readStoreOrder(orderId)
  if(expectedRevision!==undefined&&expectedRevision!==order.admin_revision)throw Error('El pedido ha cambiado. Recarga antes de enviar el enlace.')
  const link=await storeLinkForOrder(orderId,order.admin_revision)
  if(link.mode!=='live')throw Error('En modo prueba no se envían enlaces a compradores reales.')
  return sendOrderEmail(order,`shop-link-${orderId}-${order.admin_revision}-${Math.floor(Date.now()/300000)}`,link.url)
}
export async function confirmStoreEvent(event:Stripe.Event,session:Stripe.Checkout.Session) {
  if(session.mode!=='payment'||!z.uuid().safeParse(session.metadata?.academy_attempt_id).success)throw Error('Invalid store Checkout')
  const db=createAdminClient()
  const {data:id,error}=await db.rpc('confirm_store_checkout',{event_input:event.id,type_input:event.type,attempt_input:session.metadata!.academy_attempt_id,
    session_input:session.id,livemode_input:session.livemode,amount_input:session.amount_total,currency_input:session.currency,payment_status_input:session.payment_status,
    intent_input:typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id||null})
  if(error)throw Error('Store confirmation pending')
  if(!id)return
  const started=await db.from('store_payment_links').update({confirmation_started_at:new Date().toISOString()}).eq('order_id',id).is('confirmation_started_at',null)
  if(started.error)throw Error('Confirmation email pending')
  const {data:link,error:readError}=await db.from('store_payment_links').select('confirmation_started_at,confirmation_provider_id').eq('order_id',id).single()
  if(readError||!link)throw Error('Confirmation email unavailable')
  if(link.confirmation_provider_id)return
  if(Date.now()-Date.parse(link.confirmation_started_at)>23*3600)throw Error('Check provider delivery before retrying')
  const providerId=await sendOrderEmail(await readStoreOrder(id),'shop-paid-'+id)
  const saved=await db.from('store_payment_links').update({confirmation_provider_id:providerId}).eq('order_id',id)
  if(saved.error)throw Error('Confirmation email acknowledgement pending')
}
