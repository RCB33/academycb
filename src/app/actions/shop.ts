'use server'

import { createClient } from '@/lib/supabase/server'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'

const OrderSchema = z.object({
    request_key: z.string().uuid(),
    customer_name: z.string().trim().min(2, "El nombre es obligatorio").max(120),
    customer_email: z.string().trim().email("Email inválido").max(200),
    customer_phone: z.string().trim().min(6, "Teléfono inválido").max(30),
    items: z.array(z.object({
        product_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(20),
        size: z.string().trim().max(80).optional()
    })).min(1, "El carrito está vacío").max(20),
})

export async function submitOrderJson(data: {
    request_key: string
    customer_name: string
    customer_email: string
    customer_phone: string
    items: { product_id: string; quantity: number; size?: string }[]
}) {
    const supabase = await createClient()

    const validated = OrderSchema.safeParse(data)

    if (!validated.success) {
        const errorMsg = validated.error.issues[0]?.message || "Datos incorrectos"
        return { success: false, error: errorMsg }
    }

    const { customer_name, customer_email, customer_phone, items } = validated.data

    try {
        const { data: orderId, error } = await supabase.rpc('place_store_order', {
            customer_name_input: customer_name,
            customer_email_input: customer_email,
            customer_phone_input: customer_phone,
            items_input: items,
            request_key_input: validated.data.request_key
        })

        if (error) throw error
        for (const path of ['/admin/tienda','/portal/tienda','/tienda','/']) revalidatePath(path)
        return { success: true, orderId }

    } catch (error) {
        const message = typeof error === 'object' && error && 'message' in error ? String(error.message) : ''
        const safe = /^(Stock insuficiente para |Talla no disponible|Color no disponible|Opción no disponible|Producto no disponible|La solicitud de pedido ha cambiado)/.test(message) ? message : 'No se pudo confirmar el pedido. Reintenta con el mismo carrito para comprobar su estado.'
        return { success: false, error: safe }
    }
}

export async function getCartAvailability(ids: string[]) {
    const parsed = z.array(z.string().uuid()).max(20).safeParse(ids)
    if (!parsed.success) return { success: false as const, products: [] }
    const supabase = await createClient()
    const { data, error } = await supabase.from('store_products').select('id,price,stock_by_size,variant_type').in('id', parsed.data).eq('is_active', true)
    return error ? { success: false as const, products: [] } : { success: true as const, products: data || [] }
}
