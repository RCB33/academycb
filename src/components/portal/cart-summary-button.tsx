'use client'

import { ChevronRight, ShoppingBag } from 'lucide-react'
import { useCart } from '@/context/cart-context'
import { useT } from '@/lib/i18n/client'
import { useViewOnly } from '@/components/admin/view-only'

export function CartSummaryButton({ className }: { className: string }) {
    const { cartCount, cartTotal, setIsCartOpen } = useCart()
    const translate = useT()
    const viewOnly = useViewOnly()
    if (!cartCount || viewOnly) return null

    const total = new Intl.NumberFormat(translate.locale, { style: 'currency', currency: 'EUR' }).format(cartTotal)

    return (
        <div className={className}>
            <button type="button" aria-haspopup="dialog" onClick={() => setIsCartOpen(true)}
                className="flex min-h-12 w-full items-center gap-2 rounded-xl bg-gold px-4 py-2 text-base font-bold text-navy shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">
                <ShoppingBag aria-hidden="true" className="size-5 shrink-0" />
                <span>{translate("Ver carrito")}</span>
                <span className="rounded-full bg-navy px-2 py-0.5 text-sm text-white">{cartCount}</span>
                <span className="ml-auto whitespace-nowrap">{total}</span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
            </button>
        </div>
    )
}
