'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { configuredStripe } from '@/lib/stripe-payments'
import { sendStoreLink } from '@/lib/store-checkout'

const base=z.object({id:z.uuid(),revision:z.number().int().nonnegative()})
const edit=z.discriminatedUnion('action',[
  base.extend({action:z.literal('cancel')}),
  base.extend({action:z.literal('edit'),send:z.boolean(),name:z.string().trim().min(2).max(120),email:z.email().max(200),phone:z.string().trim().max(30),
    items:z.array(z.object({product_id:z.uuid(),size:z.string().min(1).max(80),quantity:z.number().int().min(1).max(20),
      price:z.number().min(0).max(100000).multipleOf(0.01)})).min(1).max(20)}),
])

export async function reviseStoreOrder(input:unknown):Promise<{saved?:boolean;sent?:boolean;error?:string}> {
  const {user}=await requireAdmin()
  const parsed=edit.safeParse(input)
  if(!parsed.success)return {error:'Revisa el comprador y las líneas del pedido. Usa cantidades enteras y precios con hasta dos decimales.'}
  const v=parsed.data, details=v.action==='edit'?v:null
  const db=createAdminClient()
  const args={actor_input:user.id,order_input:v.id,revision_input:v.revision,cancel_input:v.action==='cancel',
    name_input:details?.name??null,email_input:details?.email??null,phone_input:details?.phone??null,items_input:details?.items??null}
  for(let turn=0;turn<3;turn++){
    const {data,error}=await db.rpc('revise_store_order',args)
    if(error){
      const known=/^(El pedido ha cambiado|Solo se pueden corregir|Revisa el recibo|Revisa el catálogo|Hay un pago en preparación|Stock insuficiente|El total debe)/
      return {error:known.test(error.message)?error.message:'No se pudo corregir el pedido. Comprueba el recibo y recarga los datos.'}
    }
    if(data?.saved){
      for(const path of ['/admin/tienda','/admin/finanzas','/portal/tienda','/portal/pagos','/tienda','/'])revalidatePath(path)
      if(details?.send){
        try {await sendStoreLink(v.id,data.revision);return {saved:true,sent:true}}
        catch {return {saved:true,error:'Pedido guardado. El envío del correo no está confirmado. Revisa el pedido y usa «Enviar enlace de pago» para reintentarlo.'}}
      }
      return {saved:true}
    }
    if(!data?.session||!data?.expire)return {error:'Recarga el pedido antes de continuar.'}
    // Never close the local attempt on a timeout or an ambiguous Stripe response.
    try {
      const {stripe,mode}=configuredStripe(true)
      if(mode!==data.mode)return {error:'La sesión de pago corresponde a otro entorno. Revisa el recibo antes de editar.'}
      let session=await stripe.checkout.sessions.retrieve(data.session)
      if(session.metadata?.purpose!=='academy_store'||session.metadata.academy_attempt_id!==data.expire||session.livemode!==(mode==='live'))return {error:'Comprueba la sesión de pago de este pedido.'}
      if(session.status==='open')session=await stripe.checkout.sessions.expire(data.session)
      if(session.status!=='expired'||session.payment_status==='paid')return {error:'Stripe está confirmando el pago. Actualiza el pedido antes de modificarlo.'}
      const closed=await db.from('receipt_checkout_attempts').update({state:'expired'}).eq('id',data.expire).eq('shop_order_id',v.id).eq('stripe_session_id',data.session).in('state',['open','creating'])
      if(closed.error)throw closed.error
    }catch{return {error:'No se ha podido confirmar el cierre del pago anterior en Stripe. Actualiza el pedido y vuelve a intentarlo.'}}
  }
  return {error:'La familia está abriendo el pago. Actualiza el pedido antes de editarlo.'}
}
