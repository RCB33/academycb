import 'server-only'

import { createClient } from '@/lib/supabase/server'

import type { StoreProduct } from '@/lib/store-inventory'
export type { StoreProduct } from '@/lib/store-inventory'

export async function getPublicProducts(): Promise<StoreProduct[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
        .from('store_products')
        .select('id, name, description, price, stock, sizes, stock_by_size, image_url, size_guide_url, variant_type, catalog_category, catalog_position, catalog_name')
        .eq('is_active', true)
        .order('created_at', { ascending: false })

    if (error) {
        console.error('Unable to load store products:', error)
        return []
    }

    return (data || []).map((product) => ({
        ...product,
        price: Number(product.price)
    }))
}
