import { renderCommunicationEmail } from './communication-email'

export type StoreLine = { id:string; product_name:string; quantity:number; price:number; size:string|null; variant_type:string }
export type StoreOrder = { id:string; admin_revision:number; customer_name:string; customer_email:string; total_amount:number; status:string; order_items:StoreLine[] }
export const euro = (value:number) => new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(value)
const escape = (s:string) => s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export function storeOrderEmail(order:StoreOrder, link?:string) {
  const ref = order.id.slice(0,8).toUpperCase()
  const subject = link ? `Tu pedido ${ref} está listo para pagar` : `Pago confirmado · Pedido ${ref}`
  const intro = link ? 'Hemos reservado estas prendas para ti. Puedes pagar tu pedido con tarjeta desde el botón de abajo.'
    : '¡Tu equipación está pagada! Aquí tienes el detalle de tu pedido de la tienda de Academy Costa Brava.'
  const lines = [...order.order_items].sort((a,b)=>a.id.localeCompare(b.id))
  const variant = (i:StoreLine) => i.size ? `${i.variant_type==='color'?'Color':'Talla'} ${i.size}` : ''
  const total = link ? 'Total pendiente' : 'Total pagado con tarjeta'
  const text = [`Hola, ${order.customer_name}.`,intro,...lines.map(i=>`${i.product_name} · ${variant(i)} · ${i.quantity} × ${euro(i.price)} = ${euro(i.quantity*i.price)}`),`${total}: ${euro(order.total_amount)}`,link||'Para cualquier consulta sobre la entrega, responde a este correo.'].join('\n\n')
  const rows = lines.map(i=>`<tr><td style="padding:14px 6px;border-bottom:1px solid #e1e6eb"><strong>${escape(i.product_name)}</strong><br><span style="font-size:13px;color:#526174">${escape(variant(i))} · ${i.quantity} × ${euro(i.price)}</span></td><td align="right" style="white-space:nowrap;border-bottom:1px solid #e1e6eb">${euro(i.quantity*i.price)}</td></tr>`).join('')
  const cart = `<table width="100%" cellpadding="0" cellspacing="0" aria-label="Detalle del pedido" style="margin:18px 0;color:#10294a">${rows}<tr><th align="left" style="padding:16px 6px">${total}</th><td align="right" style="font-weight:bold;font-size:19px">${euro(order.total_amount)}</td></tr></table>`
  const message = `Hola, ${order.customer_name}.\n\n${intro}`
  const action = link ? {label:'Pagar mi pedido con tarjeta',href:link} : undefined
  return {subject,text,html:renderCommunicationEmail(subject,message,action,undefined,false,cart)}
}
