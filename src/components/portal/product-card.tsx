'use client'

import { useRef, useState } from 'react'
import { Minus, Plus, ShoppingCart } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useCart } from '@/context/cart-context'
import { useViewOnly } from '@/components/admin/view-only'
import { useT } from '@/lib/i18n/client'
import { sizeAvailable, type StoreProduct } from '@/lib/store-inventory'
import { displayProduct } from '@/lib/shop-display'
import { orderedClothingSizes } from '@/lib/size-guide'
import { SizeGuide } from './size-guide'

export function ProductCard({ product }: { product: StoreProduct }) {
  const t = useT(), viewOnly = useViewOnly()
  const { addToCart, items } = useCart()
  const [open, setOpen] = useState(false)
  const [size, setSize] = useState(product.sizes.length === 1 ? product.sizes[0] : '')
  const [quantity, setQuantity] = useState(1)
  const added = useRef(false)
  const { featured, title } = displayProduct(product)
  const label = product.catalog_name || t(title)
  const image = product.image_url || '/logo-academy.png'
  const price = new Intl.NumberFormat(t.locale, { style: 'currency', currency: 'EUR' })
  const color = product.variant_type === 'color'
  const options = color ? product.sizes : orderedClothingSizes(product.sizes)
  const soldOut = !options.some(option => sizeAvailable(product, option) > 0)
  const prompt = t(color ? 'Selecciona tu color' : 'Selecciona tu talla')
  const available = sizeAvailable(product, size)
  const inCart = items.find(item => item.product_id === product.id && item.size === size)?.quantity || 0
  const limit = Math.max(0, Math.min(20, available) - inCart)
  const count = Math.min(quantity, Math.max(1, limit))
  const full = !inCart && items.length >= 20
  const description = product.description?.split('\n').filter(line => color || line.trim() !== 'Elige tu color.').join(' ')
  function add() {
    if (viewOnly || !size || !limit || full) return
    added.current = true
    setOpen(false)
    addToCart({ product_id: product.id, name: product.name, price: Number(product.price), size,
      variant_type: product.variant_type || 'size', quantity: count, availableStock: available, image_url: image })
  }

  return <article data-variant={color ? 'color' : 'size'} data-sold-out={soldOut}
    className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-navy shadow-sm transition-shadow hover:shadow-lg focus-within:ring-2 focus-within:ring-gold">
    <div className="relative aspect-square overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt={product.name} loading="lazy" className={`h-full w-full object-contain motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105 ${featured ? "pb-6 max-[365px]:pb-9" : ""}`} />
      {featured && <span className="absolute inset-x-0 bottom-0 bg-gold px-1 py-1 text-center text-[10px] font-extrabold uppercase tracking-wide sm:text-xs">{t('Equipación oficial')}</span>}
    </div>
    <div className="flex flex-1 flex-col p-3 sm:p-5">
      <h3 className="flex-1 break-words text-sm font-bold leading-tight sm:text-lg">{label}</h3>
      <strong className="mb-3 mt-2 text-lg font-extrabold sm:text-xl">{price.format(product.price)}</strong>
      <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) { added.current = false; setQuantity(1) } }}>
        <DialogTrigger asChild>
          <button type="button" className="min-h-11 rounded-xl bg-gold px-1 py-2 text-xs font-bold after:absolute after:inset-0 hover:bg-gold/90 sm:text-sm">
            {t(soldOut ? 'Agotado' : viewOnly ? 'Consultar disponibilidad' : 'Ver disponibilidad')}
            <span className="sr-only"> · {label}</span>
          </button>
        </DialogTrigger>
        <DialogContent onCloseAutoFocus={event => { if (added.current) event.preventDefault() }}
          className="max-w-3xl grid-rows-[minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-2xl bg-white p-0 text-navy sm:rounded-2xl [&>button]:right-1 [&>button]:top-1 [&>button]:rounded-full [&>button]:bg-white [&>button]:p-3.5">
          <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-4 sm:grid-cols-2 sm:items-center sm:p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt={product.name} className="mx-auto h-[29dvh] w-full rounded-xl object-contain sm:h-auto sm:max-h-[65dvh]" />
            <div className="min-w-0 space-y-3 sm:pt-5">
              <DialogTitle className="break-words pr-4 text-xl font-bold">{label}</DialogTitle>
              <DialogDescription className="break-words text-sm text-slate-600">
                {label !== product.name && <span className="block">{product.name}</span>}
                {description && <span className="block">{t(description.trim())}</span>}
                <strong className="mt-1 block text-xl text-navy">{price.format(product.price)}</strong>
              </DialogDescription>
              <fieldset className="min-w-0">
                <legend className="mb-2 text-sm font-bold">{prompt}</legend>
                <div className={color ? 'grid gap-2' : 'grid grid-cols-3 gap-2'}>
                  {options.map(option => {
                    const units = sizeAvailable(product, option)
                    return <button key={option} type="button" disabled={!units} aria-pressed={option === size && !!units}
                      onClick={() => { setSize(option); setQuantity(1) }}
                      className="flex min-h-12 min-w-0 flex-wrap items-center justify-center gap-x-2 rounded-xl border border-slate-300 px-2 py-1.5 text-sm hover:border-gold aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white disabled:bg-slate-100 disabled:text-slate-500">
                      <span className="max-w-full break-words font-bold">{option}</span>
                      <span className="text-xs">{units ? units + ' ' + t(units === 1 ? 'ud.' : 'uds.') : t(color ? 'Agotado' : 'Agotada')}</span>
                    </button>
                  })}
                </div>
              </fieldset>
              {!color && <SizeGuide url={product.size_guide_url} productName={product.name} />}
            </div>
          </div>
          <div className="border-t bg-white p-3 sm:px-6 sm:py-4">
            <p role="status" className="text-center text-sm text-slate-600">
              {soldOut ? t('Producto agotado') : !size ? prompt : full ? t('Máximo 20 artículos distintos por pedido.')
                : !limit ? t('No quedan más unidades disponibles de esa opción.')
                : <>{size} · {available} {t(available === 1 ? 'unidad disponible' : 'unidades disponibles')}{inCart ? ' · ' + inCart + ' ' + t('en tu carrito') : ''}</>}
            </p>
            {!viewOnly && !soldOut && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {limit > 0 && !full && <div className="flex items-center rounded-xl border">
                <button type="button" aria-label={t('Reducir cantidad')} disabled={count <= 1} className="grid size-11 place-items-center disabled:opacity-30" onClick={() => setQuantity(count-1)}><Minus size={16}/></button>
                <span className="min-w-5 text-center font-bold">{count}</span>
                <button type="button" aria-label={t('Aumentar cantidad')} disabled={count >= limit} className="grid size-11 place-items-center disabled:opacity-30" onClick={() => setQuantity(count+1)}><Plus size={16}/></button>
              </div>}
              <button type="button" disabled={!size || !limit || full} onClick={add}
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-gold px-2 py-2 text-sm font-bold hover:brightness-105 disabled:opacity-50">
                <ShoppingCart size={17} className="shrink-0" aria-hidden/>
                <span>{t('Añadir al carrito')}{count > 1 && ' · ' + price.format(product.price * count)}</span>
              </button>
            </div>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  </article>
}
