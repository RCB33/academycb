
import { getT } from '@/lib/i18n/server'
import { translateMetadata } from '@/lib/i18n/translate'
import ShopSection from "../components/shop-section";
import { getPublicProducts } from "@/lib/public-catalog";

export async function generateMetadata() {
    const translate = await getT()
    return translateMetadata({
    title: 'Tienda oficial',
    description: 'Catálogo oficial de Academy Costa Brava.'
}, translate)
}

export default async function ShopPage() {
    return <ShopSection products={await getPublicProducts()} />
}
