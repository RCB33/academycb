'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogTrigger } from '@/components/ui/dialog'
import { reviseStoreOrder } from '@/app/actions/store-order-edit'

export type CatalogItem={id:string;name:string;price:number;is_active:boolean;sizes:string[];variant_type:string}
export type EditableOrder={
  id:string;admin_revision:number;customer_name:string;customer_email:string;customer_phone:string|null;payable:boolean;
  order_items:{id:string;product_id:string|null;product_name:string;variant_type?:string;size:string;quantity:number;price:number}[]
}
const field='mt-1 block min-h-11 w-full rounded-lg border bg-white px-3 text-sm'
const money=(n:number)=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n)
export function OrderEditor({order,products}:{order:EditableOrder;products:CatalogItem[]}) {
  const [open,setOpen]=useState(false)
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="outline">Editar pedido</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Editar pedido {order.id.slice(0,8).toUpperCase()}</DialogTitle>
      <DialogDescription>Corrige las prendas y los datos de entrega. Al guardar se actualizarán las existencias y el recibo pendiente.</DialogDescription></DialogHeader>
      {open&&<EditorForm key={order.admin_revision} order={order} products={products} close={()=>setOpen(false)}/>}
    </DialogContent></Dialog>
}
function EditorForm({order,products,close}:{order:EditableOrder;products:CatalogItem[];close:()=>void}){
  const router=useRouter()
  const [name,setName]=useState(order.customer_name),[email,setEmail]=useState(order.customer_email),[phone,setPhone]=useState(order.customer_phone||'')
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const [lines,setLines]=useState(()=>order.order_items.map(i=>({key:i.id,product_id:i.product_id||'',size:i.size||'',quantity:String(i.quantity),price:String(i.price)})))
  function update(key:string,value:Partial<(typeof lines)[number]>) {setLines(prev=>prev.map(i=>i.key===key?{...i,...value}:i))}
  const total=lines.reduce((n,i)=>n+Math.round(Number(i.price)*100)*Number(i.quantity),0)/100
  return <form className="space-y-4" onSubmit={async e=>{
    e.preventDefault();if(busy)return
    const send=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='send'
    if(!confirm(send?`¿Guardar el pedido por ${money(total)} y enviar el enlace a ${email}? Los enlaces anteriores dejarán de servir.`:'¿Guardar los cambios y desactivar los enlaces de pago anteriores?'))return
    setBusy(true);setError('')
    try{
      const result=await reviseStoreOrder({action:'edit',id:order.id,revision:order.admin_revision,name,email,phone,send,
        items:lines.map(i=>({product_id:i.product_id,size:i.size,quantity:Number(i.quantity),price:Number(i.price)}))})
      if(!result.saved){setError(result.error||'No se pudo guardar.');return}
      if(result.error)toast.warning(result.error);else toast.success(result.sent?'Pedido actualizado y correo enviado.':'Pedido actualizado.')
      close();router.refresh()
    }catch{setError('No se pudo confirmar el resultado. Cierra y actualiza antes de reintentar.')}
    finally{setBusy(false)}
  }}><fieldset disabled={busy} className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2"><label>Nombre del comprador<input required minLength={2} maxLength={120} className={field} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Teléfono<input type="tel" maxLength={30} className={field} value={phone} onChange={e=>setPhone(e.target.value)}/></label>
    <label className="sm:col-span-2">Correo que recibirá el enlace<input type="email" required maxLength={200} className={field} value={email} onChange={e=>setEmail(e.target.value)}/></label></div>
    {lines.map(i=>{
      const product=products.find(p=>p.id===i.product_id)
      return <fieldset key={i.key} className="grid grid-cols-2 gap-3 rounded-xl border p-3 text-sm">
        <label className="col-span-2">Prenda<select required className={field} value={i.product_id} onChange={e=>{
          const p=products.find(item=>item.id===e.target.value)
          if(p)update(i.key,{product_id:p.id,size:p.sizes.length===1?p.sizes[0]:'',price:String(p.price)})
        }}><option value="" disabled>Elige una prenda</option>{products.filter(p=>p.is_active||p.id===i.product_id).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>{product?.variant_type==='color'?'Color':'Talla'}<select required className={field} value={i.size} onChange={e=>update(i.key,{size:e.target.value})}><option value="">Elige una opción</option>{product?.sizes.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Unidades<input required type="number" min="1" max="20" step="1" className={field} value={i.quantity} onChange={e=>update(i.key,{quantity:e.target.value})}/></label>
        <label>Precio por unidad (€)<input required type="number" min="0" max="100000" step="0.01" className={field} value={i.price} onChange={e=>update(i.key,{price:e.target.value})}/></label>
        <button type="button" className="self-end min-h-11 text-red-700 underline" onClick={()=>setLines(prev=>prev.filter(l=>l.key!==i.key))}>Quitar prenda</button>
      </fieldset>
    })}
    <Button type="button" variant="outline" disabled={lines.length>=20} onClick={()=>setLines(prev=>[...prev,{key:crypto.randomUUID(),product_id:'',size:'',quantity:'1',price:''}])}>Añadir prenda</Button>
    <p className="flex justify-between border-t pt-3 font-bold"><span>Total del pedido</span>{money(total)}</p>
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!lines.length||busy} variant="outline">Guardar cambios</Button>
      {order.payable&&<Button type="submit" value="send" disabled={!lines.length||busy}>{busy?'Guardando…':'Guardar y enviar enlace'}</Button>}</div>
  </fieldset>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}</form>
}
