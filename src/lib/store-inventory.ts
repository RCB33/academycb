import { z } from 'zod'
import { validSizeGuideUrl } from './size-guide'

export const stockBySizeSchema = z.record(z.string().min(1).max(80).refine(s => s === s.trim(), 'La opción no puede empezar ni terminar con espacios.'), z.number().int().min(0).max(100000)).superRefine((stock, ctx) => {
  const sizes = Object.keys(stock)
  if (!sizes.length || sizes.length > 20 || new Set(sizes.map(s => s.toLowerCase())).size !== sizes.length || sizes.some(s => ['__proto__','constructor','prototype'].includes(s))) ctx.addIssue({ code: 'custom', message: 'Indica entre 1 y 20 opciones distintas y sus existencias.' })
})
const displaySchema = z.object({
  catalog_category: z.enum(['kit','outerwear','accessories']).nullable().optional(),
  catalog_position: z.number().int().min(1).max(999).nullable().optional(),
  catalog_name: z.string().trim().min(1).max(60).nullable().optional(),
})
export const productSchema = displaySchema.extend({
  id: z.string().uuid().optional(), updated_at: z.string().optional(),
  name: z.string().trim().min(2).max(120), description: z.string().trim().max(1000),
  price: z.number().min(0).max(100000).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.000001, 'Usa como máximo dos decimales.'),
  variant_type: z.enum(['size','color']).default('size'),
  stock_by_size: stockBySizeSchema,
  image_url: z.string().url().refine(value => value.startsWith('https://')),
  size_guide_url: z.string().refine(validSizeGuideUrl, 'Sube una guía de tallas válida.').nullable().optional(),
  is_active: z.boolean(),
}).refine(p => !p.id || !!p.updated_at, 'Recarga el catálogo antes de editar el producto.')
export type StoreProduct = z.infer<typeof displaySchema> & {
  id: string; name: string; description: string; price: number; stock: number;
  sizes: string[]; stock_by_size: Record<string, number>; image_url: string | null;
  variant_type?: 'size' | 'color';
  size_guide_url?: string | null;
  is_active?: boolean; updated_at?: string;
}
export function sizeAvailable(product: Pick<StoreProduct, 'stock_by_size'>, size: string) {
  const value = Object.hasOwn(product.stock_by_size || {}, size) ? product.stock_by_size[size] : 0
  return Number.isInteger(value) && value > 0 ? value : 0
}
