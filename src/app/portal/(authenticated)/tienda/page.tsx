
import { getT } from '@/lib/i18n/server'
import { createClient } from '@/lib/supabase/server'
import CartDrawer from '@/app/(public)/components/cart-drawer'
import { CartSummaryButton } from '@/components/portal/cart-summary-button'
import ShopSection from '@/app/(public)/components/shop-section'
import { ShoppingBag } from 'lucide-react'
import { PortalPageHeader } from '@/components/portal/portal-page-header'

export default async function TiendaPage() {
    const translate = await getT()

    const supabase = await createClient()

    const { data: dbProducts } = await supabase
        .from('store_products')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })

    const products = dbProducts || []

    return (
        <div className="max-w-6xl mx-auto space-y-8">
            <CartSummaryButton className="sticky top-0 z-30 rounded-xl bg-white shadow-md md:ml-auto md:max-w-sm" />
            <PortalPageHeader icon={<ShoppingBag className="h-6 w-6" />} title={translate("Tienda oficial")} description={translate("Material oficial Academy para tus jugadores, con entrega coordinada por la academia.")} />

            <ShopSection products={products} portal />

            <div className="rounded-2xl border border-gold/30 bg-gold/10 p-6 text-center">
                <h3 className="mb-2 font-bold text-navy">{translate("¿Necesitas ayuda con las tallas?")}</h3>
                <p className="text-sm text-navy/75">{translate("Consulta en secretaría o con el entrenador antes de realizar el pedido para probarte las prendas de muestra.")}</p>
            </div>
            <CartDrawer />
        </div>
    )
}
