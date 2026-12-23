import type { StoreProduct } from './store-inventory'

export const categories = { kit: 'Equipación oficial', outerwear: 'Abrigo', accessories: 'Accesorios' } as const
export type Category = keyof typeof categories

// Existing product names remain unchanged in orders, stock and receipts.
const collection: Record<string, [Category, number, string]> = {
  'uniforme entrenamiento oficial academy': ['kit', 1, 'Pack de entrenamiento'],
  'conjunto invierno oficial academy': ['kit', 2, 'Chándal completo'],
  'sudadera de entrenamiento': ['kit', 3, 'Sudadera de entrenamiento'],
  'mochila nike de fútbol · azul marino': ['accessories', 4, 'Mochila Nike'],
  'pantalón de chándal nike · academy costa brava': ['kit', 5, 'Pantalón de chándal'],
  'sudadera con capucha academy costa brava': ['outerwear', 6, 'Sudadera con capucha'],
  'abrigo largo nike para adultos · azul marino / negro': ['outerwear', 7, 'Abrigo largo de adulto'],
  'balón de fútbol nike academy': ['accessories', 8, 'Balón Nike Academy'],
  'camiseta interior nike de manga larga': ['kit', 9, 'Camiseta interior'],
}

export function displayProduct(product: StoreProduct) {
  const name = product.name.trim().toLowerCase()
  const preset = Object.hasOwn(collection, name) ? collection[name] : undefined
  const fallback: Category = /abrigo|parka|chaquet|cortavientos/.test(name) ? 'outerwear'
    : /balón|mochila|botella|gorra|bolsa/.test(name) ? 'accessories' : 'kit'
  return {
    category: product.catalog_category ?? preset?.[0] ?? fallback,
    position: product.catalog_position ?? preset?.[1] ?? 999,
    title: product.catalog_name || preset?.[2] || product.name,
    featured: name === 'uniforme entrenamiento oficial academy',
  }
}

export function sortCatalog(products: StoreProduct[]) {
  // For equal positions an explicit admin preference takes priority over a preset.
  return [...products].sort((a,b) => displayProduct(a).position - displayProduct(b).position
    || Number(!!b.catalog_position) - Number(!!a.catalog_position))
}
