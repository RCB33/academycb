'use server'

import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import { stripeCheckoutMode } from '@/lib/stripe-availability'
import { storeLinkForOrder, sendStoreLink, openStoreCheckout } from '@/lib/store-checkout'
import { submitOrderJson } from './shop'

export async function storeCardMode() { return stripeCheckoutMode() }
export async function payForCart(input:Parameters<typeof submitOrderJson>[0]) {
  if(!await stripeCheckoutMode())return {success:false,error:'El pago con tarjeta no está disponible en este momento.'}
  const placed=await submitOrderJson(input)
  if(!placed.success || !placed.orderId)return {success:false,error:placed.error||'Revisa el carrito.'}
  try {
    const link=await storeLinkForOrder(placed.orderId,0)
    try { return {success:true,url:await openStoreCheckout(link.token)} }
    catch { return {success:true,url:link.url} }
  } catch {
    return {success:false,error:`Tu pedido ${String(placed.orderId).slice(0,8).toUpperCase()} está registrado. Puedes reintentar con el mismo carrito o pedir el enlace a secretaría.`}
  }
}
export async function continueStoreCheckout(token:string) {
  try {return {url:await openStoreCheckout(token)}}
  catch {return {error:'No se ha podido abrir el pago. Actualiza el estado del pedido antes de reintentar. Secretaría puede revisar el recibo.'}}
}
export async function emailStorePaymentLink(id:string,revision?:number) {
  await requireAdmin()
  if(!z.uuid().safeParse(id).success)return {error:'Pedido no válido.'}
  try {await sendStoreLink(id,revision);return {success:true}}
  catch(e){return {error:e instanceof Error&&/^(El pedido ha cambiado|El pedido necesita|El pago con tarjeta|El proveedor|El servicio de correo|En modo prueba)/.test(e.message)?e.message:'No se ha podido confirmar el envío. Revisa el recibo y vuelve a intentarlo.'}}
}
