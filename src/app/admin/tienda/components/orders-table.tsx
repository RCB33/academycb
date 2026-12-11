'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog'
import { manageStoreOrder } from '@/app/actions/admin-shop'
import { OrderEditor, type CatalogItem, type EditableOrder } from './order-editor'
import { reviseStoreOrder } from '@/app/actions/store-order-edit'
import { emailStorePaymentLink } from '@/app/actions/store-payment'
import { toast } from 'sonner'

type Order = EditableOrder & { editable:boolean;receiptPaid:boolean;total_amount:number;status:string;created_at:string }
const labels: Record<string,string> = { pending: 'Pendiente', paid: 'Pagado', shipped: 'Enviado', completed: 'Entregado', cancelled: 'Cancelado' }
export function OrdersTable({ orders,products }: { orders: Order[];products: CatalogItem[] }) {
  const [search, setSearch] = useState(''), [status, setStatus] = useState(''), [busy, setBusy] = useState(false)
  const router = useRouter()
  async function change(order: Order, next: 'completed' | 'cancelled') {
    if (!confirm(next === 'cancelled' ? `¿Cancelar solo el pedido ${order.id.slice(0,8).toUpperCase()} de ${order.customer_name}? Se liberarán las prendas y se desactivará su enlace de pago.` : '¿Marcar este pedido como entregado? Esto no lo marca como pagado.')) return
    setBusy(true)
    try {
      if(next==='cancelled') {
        const result=await reviseStoreOrder({action:'cancel',id:order.id,revision:order.admin_revision})
        if(result.saved)toast.success('Pedido cancelado y existencias devueltas.');else toast.error(result.error)
        router.refresh();return
      }
      const result = await manageStoreOrder(order.id, next); if (!result.success) toast.error(result.error); else { toast.success('Entrega registrada'); router.refresh() } }
    catch { toast.error('No se pudo confirmar el cambio. Recarga los pedidos antes de reintentar.') }
    finally { setBusy(false) }
  }
  async function sendLink(order:Order) {
    if(!confirm(`¿Enviar el enlace de pago de este pedido a ${order.customer_email}?`))return
    setBusy(true)
    try {const result=await emailStorePaymentLink(order.id,order.admin_revision);if(result.success)toast.success('Correo de pago enviado.');else toast.error(result.error);router.refresh()}
    catch {toast.error('No se ha podido confirmar el envío del correo.')}
    finally {setBusy(false)}
  }
  const duplicates=new Map<string,string[]>()
  function signature(o:Order) {
    return JSON.stringify([o.customer_email.trim().toLowerCase(),o.total_amount,o.order_items.map(i=>JSON.stringify([i.product_id,i.size,i.quantity,i.price])).sort()])
  }
  for(const order of orders.filter(o=>o.editable)) {
    const key=signature(order);duplicates.set(key,[...(duplicates.get(key)||[]),order.id])
  }
  const visible = orders.filter(o => (!status || o.status === status) && `${o.id} ${o.customer_name} ${o.customer_email}`.toLowerCase().includes(search.toLowerCase()))
  return <div className="space-y-4"><div className="flex flex-wrap gap-3"><Input aria-label="Buscar pedido" placeholder="Nombre, correo o referencia…" value={search} onChange={e => setSearch(e.target.value)} className="max-w-sm bg-white" /><select aria-label="Estado del pedido" value={status} onChange={e => setStatus(e.target.value)} className="min-h-11 rounded-lg border bg-white px-3"><option value="">Todos los estados</option>{Object.entries(labels).map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></div>
    <p className="text-sm text-slate-600">El pedido reserva las prendas. La entrega y el cobro se registran por separado. <Link href="/admin/finanzas" className="font-semibold underline">Ir a cobros y finanzas</Link></p>
    <div className="grid gap-4 lg:grid-cols-2">{visible.map(order => <article key={order.id} className="space-y-4 rounded-xl border bg-white p-5"><div className="flex justify-between gap-3"><div><p className="text-xs text-slate-500">{order.id.slice(0,8).toUpperCase()} · {new Date(order.created_at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}</p><h3 className="mt-2 font-bold">{order.customer_name}</h3><p className="break-all text-sm text-slate-600">{order.customer_email} · {order.customer_phone}</p></div><span className="h-fit rounded-lg bg-slate-100 px-2 py-1 text-sm">{labels[order.status] || order.status}</span></div>
      {order.editable&&duplicates.get(signature(order))!.length>1&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Posible duplicado · Mismo correo, prendas e importe que {duplicates.get(signature(order))!.filter(id=>id!==order.id).map(id=>id.slice(0,8).toUpperCase()).join(', ')}.</p>}
      <div className="flex items-center justify-between gap-3"><strong>Total: {Number(order.total_amount).toFixed(2)} €</strong><Dialog><DialogTrigger asChild><Button variant="outline">Ver detalles</Button></DialogTrigger><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Pedido {order.id.slice(0,8).toUpperCase()}</DialogTitle><DialogDescription>{order.customer_name} · {labels[order.status] || order.status}</DialogDescription></DialogHeader>
        <ul className="divide-y">{order.order_items.map(item => <li key={item.id} className="flex justify-between gap-4 py-4"><div><strong>{item.product_name}</strong><p className="text-sm text-slate-600">{item.variant_type === 'color' ? 'Color' : 'Talla'} {item.size || 'Única'} · {item.quantity} ud.</p></div><span>{(Number(item.price) * item.quantity).toFixed(2)} €</span></li>)}</ul><p className="flex justify-between border-t pt-4 font-bold"><span>Total del pedido</span><span>{Number(order.total_amount).toFixed(2)} €</span></p>
        <p className="text-sm text-slate-600">Consulta los cobros en Finanzas. Marcar la entrega no acredita un pago.</p>
        <div className="flex flex-wrap gap-3">{['pending','paid','shipped'].includes(order.status) && <Button disabled={busy} onClick={() => change(order,'completed')}>Marcar entregado</Button>}</div>
      </DialogContent></Dialog></div>
      {order.editable&&<div className="flex flex-wrap gap-2"><OrderEditor order={order} products={products}/><Button variant="ghost" disabled={busy} onClick={()=>change(order,'cancelled')}>Cancelar este pedido</Button></div>}
      {order.payable?<Button disabled={busy} onClick={()=>sendLink(order)}>Enviar enlace de pago</Button>:order.receiptPaid?<p className="text-sm text-emerald-700">Pago recibido</p>:order.status!=='cancelled'&&<Link href="/admin/finanzas" className="text-sm underline">Revisar recibo en Finanzas</Link>}
    </article>)}</div>{!visible.length && <p className="rounded-xl border border-dashed p-8 text-center text-slate-500">No hay pedidos con estos filtros.</p>}
  </div>
}
