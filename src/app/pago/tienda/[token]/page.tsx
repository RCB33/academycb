import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getT } from '@/lib/i18n/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripeCheckoutMode } from '@/lib/stripe-availability'
import { orderForStoreToken,readStoreOrder } from '@/lib/store-checkout'
import { euro } from '@/lib/store-order-email'
import { ResultRefresh } from '../../resultado/result-refresh'
import { StorePayButton } from './pay-button'

export const dynamic='force-dynamic'
export const metadata:Metadata={title:'Tu pedido · Academy Costa Brava',robots:{index:false,follow:false},referrer:'no-referrer'}
export default async function StorePaymentPage({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<{vuelta?:string;cancelado?:string}>}) {
  const {token}=await params,query=await searchParams,t=await getT()
  const id=await orderForStoreToken(token)
  if(!id)notFound()
  const db=createAdminClient()
  const [order,receipt,mode,attempt]=await Promise.all([
    readStoreOrder(id),db.from('payments').select('status,amount,manual_receipt_allocations(id)').eq('type','shop').eq('ref_id',id).maybeSingle(),stripeCheckoutMode(),
    db.from('receipt_checkout_attempts').select('state,mode').eq('shop_order_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle(),
  ])
  const paid=receipt.data?.status==='paid'
  const testPaid=attempt.data?.mode==='test'&&attempt.data?.state==='paid'&&mode==='test'
  const payable=!!mode && ['pending','failed'].includes(receipt.data?.status||'') && Number(receipt.data?.amount)===Number(order.total_amount)
    && ['pending','shipped','completed'].includes(order.status) && !receipt.data?.manual_receipt_allocations?.length
  const processing=!paid&&!testPaid&&query.vuelta==='1'&&['open','creating'].includes(attempt.data?.state||'')
  const title=paid?'Pedido pagado':testPaid?'Pago de prueba confirmado':processing?'Estamos confirmando tu pago':order.status==='cancelled'?'Pedido cancelado':'Tu pedido de la tienda'
  return <main className="mx-auto max-w-xl space-y-5 px-4 py-10 text-navy">
    <header className="rounded-2xl bg-navy p-6 text-white"><img src="/email-logo.png" alt="Academy Costa Brava" width="56" height="56"/>
      <p className="mt-4 text-sm text-gold">{t('Pedido')} {id.slice(0,8).toUpperCase()}</p><h1 className="text-3xl font-bold">{t(title)}</h1></header>
    <ul className="divide-y">{order.order_items.map(i=><li key={i.id} className="flex items-center justify-between gap-4 py-3"><div><strong>{i.product_name}</strong>
      <p className="text-sm">{i.size&&`${t(i.variant_type==='color'?'Color':'Talla')} ${i.size} · `}{i.quantity} × {euro(i.price)}</p></div><b>{euro(i.quantity*i.price)}</b></li>)}</ul>
    <p className="flex justify-between border-t pt-4 text-xl font-bold"><span>{t(paid?'Total pagado':'Total del pedido')}</span>{euro(order.total_amount)}</p>
    {processing?<ResultRefresh pending/>:paid?<p>{t('El pago de tu pedido está confirmado.')}</p>:testPaid?<p>{t('La prueba ha terminado sin registrar un cobro real.')}</p>:payable?<StorePayButton token={token} test={mode==='test'}/>:<p>{t('Para consultar este pedido, contacta con secretaría.')}</p>}
    <Link href="/tienda" className="block text-center underline">{t('Volver a la tienda')}</Link></main>
}
