'use client'

import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import { toast } from 'sonner'
import { useT } from '@/lib/i18n/client'
import { getCartAvailability } from '@/app/actions/shop'
import { sizeAvailable } from '@/lib/store-inventory'

export type CartItem = { id: string; product_id: string; name: string; price: number; size: string; variant_type?: 'size' | 'color'; quantity: number; image_url: string; availableStock?: number }
interface CartContextType {
  items: CartItem[]; addToCart: (item: Omit<CartItem, 'id'>) => void; removeFromCart: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void; clearCart: () => void;
  isCartOpen: boolean; setIsCartOpen: (open: boolean) => void; cartTotal: number; cartCount: number;
  refreshAvailability: () => Promise<boolean>; stockChecking: boolean;
}
const CartContext = createContext<CartContextType | undefined>(undefined)
export function CartProvider({ children }: { children: React.ReactNode }) {
  const translate = useT()
  const [items, setItems] = useState<CartItem[]>([]), [isCartOpen, setIsCartOpen] = useState(false), [mounted, setMounted] = useState(false), [stockChecking, setStockChecking] = useState(false)
  const itemsRef = useRef(items)
  useEffect(() => {
    setMounted(true)
    try { const saved = JSON.parse(localStorage.getItem('academy_cart') || '[]'); if (Array.isArray(saved)) { const initial = saved.filter(i => i && typeof i.product_id === 'string' && typeof i.size === 'string' && Number.isInteger(i.quantity) && i.quantity > 0).slice(0,20); itemsRef.current = initial; setItems(initial) } } catch { /* Ignore invalid local cart. */ }
  }, [])
  useEffect(() => { if (mounted) localStorage.setItem('academy_cart', JSON.stringify(items)) }, [items, mounted])
  const refreshAvailability = useCallback(async () => {
    const ids = [...new Set(itemsRef.current.map(i => i.product_id))]
    if (!ids.length) return true
    setStockChecking(true)
    try {
      const result = await getCartAvailability(ids)
      if (!result.success) { toast.error(translate('No se pudieron comprobar las existencias. Vuelve a intentarlo.')); return false }
      let valid = true
      const next = itemsRef.current.map(item => {
        if (!ids.includes(item.product_id)) { valid = false; return item }
        const product = result.products.find(p => p.id === item.product_id)
        const availableStock = product ? sizeAvailable(product, item.size) : 0
        const price = product ? Number(product.price) : item.price
        if (availableStock < item.quantity || item.price !== price) valid = false
        return { ...item, availableStock, price, variant_type: product?.variant_type || item.variant_type || 'size' as const }
      })
      itemsRef.current = next; setItems(next)
      if (!valid) toast.info(translate('El carrito se ha actualizado. Revisa las opciones, cantidades y precios antes de enviar.'))
      return valid
    } catch { toast.error(translate('No se pudieron comprobar las existencias. Vuelve a intentarlo.')); return false }
    finally { setStockChecking(false) }
  }, [translate])
  useEffect(() => { if (isCartOpen) void refreshAvailability() }, [isCartOpen, refreshAvailability])
  function addToCart(item: Omit<CartItem, 'id'>) {
    const id = `${item.product_id}-${item.size}`, current = itemsRef.current, existing = current.find(i => i.id === id)
    const quantity = (existing?.quantity || 0) + item.quantity
    if (quantity > Math.min(item.availableStock ?? 0, 20)) { toast.error(translate('No quedan más unidades disponibles de esa opción.')); return }
    if (!existing && current.length >= 20) { toast.error(translate('Máximo 20 artículos distintos por pedido.')); return }
    const next = existing ? current.map(i => i.id === id ? { ...i, ...item, quantity } : i) : [...current, { ...item, id }]
    itemsRef.current = next; setItems(next); setIsCartOpen(true); toast.success(translate('Artículo añadido al carrito.'))
  }
  function removeFromCart(id: string) { const next = itemsRef.current.filter(i => i.id !== id); itemsRef.current = next; setItems(next) }
  function updateQuantity(id: string, quantity: number) {
    if (quantity < 1) return removeFromCart(id)
    const item = itemsRef.current.find(i => i.id === id)
    if (!item || (quantity > item.quantity && quantity > Math.min(item.availableStock ?? 0, 20))) return
    const next = itemsRef.current.map(i => i.id === id ? { ...i, quantity } : i); itemsRef.current = next; setItems(next)
  }
  function clearCart() {
    itemsRef.current = []
    try { localStorage.removeItem('academy_cart') } catch { /* Storage is optional. */ }
    setItems([])
  }
  return <CartContext.Provider value={{ items, addToCart, removeFromCart, updateQuantity, clearCart, isCartOpen, setIsCartOpen, refreshAvailability, stockChecking, cartTotal: items.reduce((n,i) => n + i.price * i.quantity, 0), cartCount: items.reduce((n,i) => n + i.quantity, 0) }}>{children}</CartContext.Provider>
}
export function useCart() { const value = useContext(CartContext); if (!value) throw new Error('CartProvider missing'); return value }
