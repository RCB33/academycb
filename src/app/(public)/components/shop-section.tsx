"use client"
import { useRef, useState, type ReactElement } from "react"
import { useT } from "@/lib/i18n/client"
import { ProductCard } from "@/components/portal/product-card"
import { categories, displayProduct, sortCatalog, type Category } from "@/lib/shop-display"
import { ListFilter, ChevronRight } from "lucide-react"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import type { StoreProduct } from "@/lib/public-catalog"

function Catalog({ products, children, reset }: { reset: () => void, products: StoreProduct[], children: ReactElement }) {
    const t = useT()
    const selected = useRef<string | null>(null)
    const price = new Intl.NumberFormat(t.locale, { style: "currency", currency: "EUR" })

    if (!products.length) return null

    return (
        <Dialog>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent
                className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl bg-white p-0 text-navy sm:rounded-2xl [&>button]:right-1 [&>button]:top-1 [&>button]:p-3.5"
                onCloseAutoFocus={event => {
                    // On dismiss, let Radix restore the trigger. On selection, focus the existing card.
                    const id = selected.current
                    selected.current = null
                    const card = id && document.getElementById(id)
                    if (!card) return
                    event.preventDefault()
                    card.focus({ preventScroll: true })
                    card.scrollIntoView({ block: "start", behavior: "instant" })
                }}
            >
                <DialogHeader className="border-b border-gold p-5 pr-12 text-left">
                    <DialogTitle className="font-heading text-2xl font-bold">{t("Catálogo completo")}</DialogTitle>
                    <DialogDescription>{t("Elige un producto para ver su ficha.")}</DialogDescription>
                </DialogHeader>
                <ul className="min-h-0 divide-y overflow-y-auto overscroll-contain">
                    {products.map(product => (
                        <li key={product.id}>
                            <DialogClose asChild>
                                <button
                                    type="button"
                                    onClick={() => { reset(); selected.current = "shop-product-" + product.id }}
                                    className="flex w-full items-center gap-3 p-4 text-left text-sm hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={product.image_url || "/logo-academy.png"} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                                    <span className="min-w-0 flex-1 break-words font-semibold">
                                        {product.catalog_name || t(displayProduct(product).title)}
                                        {product.stock === 0 && <span className="block text-xs text-slate-600">{t("Producto agotado")}</span>}
                                    </span>
                                    <span className="whitespace-nowrap font-bold">{price.format(product.price)}</span>
                                    <ChevronRight className="size-4 shrink-0" aria-hidden />
                                </button>
                            </DialogClose>
                        </li>
                    ))}
                </ul>
            </DialogContent>
        </Dialog>
    )
}

export default function ShopSection({ products, portal = false }: { products: StoreProduct[], portal?: boolean }) {
    const t = useT()
    const [active, setActive] = useState<Category | 'all'>('all')
    const sorted = sortCatalog(products)
    const filtered = sorted.filter(product => active === 'all' || displayProduct(product).category === active)
    const filters = { all: 'Todo', ...categories }
    const catalogue = <Catalog products={sorted} reset={() => setActive('all')}>
        <button type="button" className="flex min-h-11 items-center gap-2 rounded-xl border border-current/40 px-4 text-sm font-bold hover:border-gold">
            <ListFilter size={17} aria-hidden />{t("Ver Catálogo Completo")}
        </button>
    </Catalog>
    return <section id="tienda" className={portal ? 'text-navy' : 'min-h-screen bg-slate-50 pb-16 text-navy'}>
        {!portal && <div className="relative isolate overflow-hidden bg-navy text-white">
            <svg aria-hidden className="pointer-events-none absolute -right-10 top-1/2 -z-10 w-[340px] -translate-y-1/2 -rotate-[22deg] text-white/10 md:right-[15%] md:w-[500px]" viewBox="0 0 360 224" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M2 2H358V222H2Z M180 2V222 M2 48H58V176H2 M358 48H302V176H358 M2 82H24V142H2 M358 82H336V142H358"/>
                <circle cx="180" cy="112" r="36"/><circle cx="180" cy="112" r="2" fill="currentColor"/>
                <path d="M58 84Q85 112 58 140 M302 84Q275 112 302 140"/>
            </svg>
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8 sm:py-8">
                <div>
                    <p className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.2em] text-gold"><span className="h-0.5 w-7 bg-gold"/>Academy Costa Brava</p>
                    <h1 className="font-heading text-4xl font-extrabold uppercase tracking-tight sm:text-6xl">{t('Tienda oficial')}</h1>
                </div>
                {catalogue}
            </div>
        </div>}
        <div className={portal ? '' : 'mx-auto max-w-7xl px-3 sm:px-8'}>
            {products.length > 0 && <div className="flex flex-wrap items-center justify-between gap-4 py-4 sm:py-6">
                <div role="group" aria-label={t('Categorías de la tienda')} className="flex w-full flex-wrap gap-1.5 sm:w-auto sm:gap-2">
                    {(Object.keys(filters) as (keyof typeof filters)[]).map(key =>
                        <button key={key} type="button" aria-pressed={key === active} onClick={() => setActive(key)}
                            className="min-h-11 grow rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold hover:border-gold aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white max-[386px]:basis-[46%] sm:px-5 sm:text-sm">
                            {t(filters[key])}
                        </button>)}
                </div>
                {portal && catalogue}
            </div>}
            {filtered.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
                {filtered.map(product => <div key={product.id} id={"shop-product-" + product.id}
                    role="group" aria-label={product.name} tabIndex={-1}
                    className="grid min-w-0 scroll-mt-44 rounded-2xl focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-4 lg:scroll-mt-24">
                    <ProductCard product={product} />
                </div>)}
            </div> : <p role="status" className="rounded-2xl border bg-white p-8 text-center">
                {t(products.length ? 'No hay productos en esta categoría.' : 'Catálogo en preparación')}
            </p>}
        </div>
    </section>
}
