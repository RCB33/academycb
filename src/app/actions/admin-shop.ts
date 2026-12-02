'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { productSchema } from '@/lib/store-inventory'
import { z } from 'zod'

function refreshShop() {
  for (const path of ['/admin/tienda', '/portal/tienda', '/tienda', '/']) revalidatePath(path)
}
export async function upsertProduct(input: unknown) {
  const { supabase } = await requireAdmin()
  const parsed = productSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || 'Datos del producto inválidos.' }
  const { id, updated_at, ...data } = parsed.data
  if (data.size_guide_url && new URL(data.size_guide_url).origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin) return { success: false, error: 'Selecciona una guía subida al catálogo de Academy.' }
  // Conditional update prevents an old admin form from overwriting a new order's stock.
  const query = id ? supabase.from('store_products').update(data).eq('id', id).eq('updated_at', updated_at!) : supabase.from('store_products').insert(data)
  const { data: saved, error } = await query.select('id').maybeSingle()
  if (error) return { success: false, error: error.message.startsWith('Hay pedidos pendientes') ? error.message : 'No se pudo guardar el producto. Revisa las opciones y las existencias.' }
  refreshShop()
  if (!saved) return { success: false, error: 'El producto o su stock han cambiado. Cierra este formulario y vuelve a abrirlo antes de guardar.' }
  return { success: true }
}
export async function hideProduct(id: string) {
  const { supabase } = await requireAdmin()
  if (!z.string().uuid().safeParse(id).success) return { success: false, error: 'Producto no válido.' }
  const { error } = await supabase.from('store_products').update({ is_active: false }).eq('id', id)
  if (error) return { success: false, error: 'No se pudo ocultar el producto.' }
  refreshShop()
  return { success: true }
}
export async function manageStoreOrder(id: string, status: 'completed' | 'cancelled') {
  const { supabase } = await requireAdmin()
  if (!z.string().uuid().safeParse(id).success || !['completed','cancelled'].includes(status)) return { success: false, error: 'Pedido o estado no válido.' }
  const { error } = await supabase.rpc('manage_store_order', { order_input: id, status_input: status })
  if (error) return { success: false, error: 'No se pudo cambiar el estado. Comprueba si ya se entregó o tiene cobros pendientes de revisar.' }
  refreshShop(); revalidatePath('/admin/finanzas')
  return { success: true }
}
