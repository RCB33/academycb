'use client'

import { useState } from 'react'
import { orderedClothingSizes } from '@/lib/size-guide'
import { SizeGuide } from './size-guide'
import { ShoppingCart } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCart } from '@/context/cart-context'
import { useViewOnly } from '@/components/admin/view-only'
import { useT } from '@/lib/i18n/client'
import { sizeAvailable, type StoreProduct } from '@/lib/store-inventory'

export function ProductCard({ product }: { product: StoreProduct }) {
  const t = useT(), viewOnly = useViewOnly()
  const { addToCart, items } = useCart()
  const [size, setSize] = useState(product.sizes.length === 1 ? product.sizes[0] : '')
  const color = product.variant_type === 'color'
  const available = sizeAvailable(product, size)
  const inCart = items.find(item => item.product_id === product.id && item.size === size)?.quantity || 0
  return <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={product.image_url || '/logo-academy.png'} alt={product.name} className="aspect-square w-full object-cover" />
    <div className="flex flex-1 flex-col gap-4 p-5"><div className="flex items-start justify-between gap-3"><h3 className="text-lg font-bold text-navy">{product.name}</h3><strong className="whitespace-nowrap text-navy">{Number(product.price).toFixed(2)} €</strong></div>
      <p className="flex-1 whitespace-pre-line text-sm text-slate-600">{product.description}</p>
      <label className="space-y-2 text-sm font-semibold text-navy"><span>{t(color ? 'Color' : 'Talla')}</span><select aria-label={`${t(color ? 'Color' : 'Talla')} · ${product.name}`} value={size} onChange={e => setSize(e.target.value)} className="min-h-11 w-full rounded-lg border bg-white px-3">
        <option value="">{t(color ? 'Elige un color' : 'Elige una talla')}</option>{(color ? product.sizes : orderedClothingSizes(product.sizes)).map(s => <option key={s} value={s} disabled={sizeAvailable(product, s) === 0}>{s}{sizeAvailable(product, s) === 0 ? ` · ${t(color ? 'Agotado' : 'Agotada')}` : ''}</option>)}
      </select></label>
      {!color && <SizeGuide url={product.size_guide_url} productName={product.name} />}
      <p className="min-h-5 text-sm text-slate-600" role="status">{product.stock === 0 ? t('Producto agotado') : size ? available === 0 ? t(color ? 'Este color está agotado' : 'Esta talla está agotada') : `${available} ${t('unidades disponibles')}${inCart ? ` · ${inCart} ${t('en tu carrito')}` : ''}` : t(color ? 'Selecciona el color para ver las unidades disponibles.' : 'Selecciona la talla para ver las unidades disponibles.')}</p>
      <Button disabled={viewOnly || !size || available <= inCart || inCart >= 20} onClick={() => addToCart({ product_id: product.id, name: product.name, price: Number(product.price), size, variant_type: product.variant_type || 'size', quantity: 1, availableStock: available, image_url: product.image_url || '/logo-academy.png' })} className="min-h-11 w-full bg-gold font-bold text-navy"><ShoppingCart className="mr-2 h-4 w-4" />{t('Añadir al carrito')}</Button>
    </div>
  </article>
}
