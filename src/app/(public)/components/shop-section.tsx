"use client"
import { useRef, type ReactElement } from "react"
import { useT } from "@/lib/i18n/client"
import { ProductCard } from "@/components/portal/product-card"
import { Button } from "@/components/ui/button"
import { ArrowRight, ChevronRight } from "lucide-react"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import type { StoreProduct } from "@/lib/public-catalog"

function Catalog({ products, children }: { products: StoreProduct[], children: ReactElement }) {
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
                                    onClick={() => { selected.current = "shop-product-" + product.id }}
                                    className="flex w-full items-center gap-3 p-4 text-left text-sm hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={product.image_url || "/logo-academy.png"} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                                    <span className="min-w-0 flex-1 break-words font-semibold">
                                        {product.name}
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

export default function ShopSection({ products }: { products: StoreProduct[] }) {
    const translate = useT()

    return (
        <section id="tienda" className="py-24 bg-white relative overflow-hidden">
            <div className="container relative z-10">
                <div className="flex flex-col md:flex-row justify-between items-end mb-16 gap-6">
                    <div className="max-w-2xl">
                        <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm font-bold text-primary backdrop-blur-md mb-4 tracking-widest uppercase">
                            {translate("Equipación oficial")}</span>
                        <h2 className="font-heading text-5xl md:text-7xl font-bold text-navy mb-4 uppercase">
                            {translate("Nuestra ")}<span className="text-primary">{translate("Tienda")}</span>
                        </h2>
                        <p className="text-xl text-gray-600">
                            {translate("Viste los colores de la academia. Productos de alta calidad diseñados para el máximo rendimiento.")}</p>
                    </div>
                    <Catalog products={products}>
                        <Button type="button" variant="outline" className="hidden md:flex border-2 border-primary text-navy hover:bg-primary font-heading font-bold uppercase tracking-wider h-12 px-8">
                            {translate("Ver Catálogo Completo")}<ArrowRight className="ml-2 h-5 w-5" />
                        </Button>
                    </Catalog>
                </div>

                {products.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
                        <h3 className="font-heading text-2xl font-bold text-navy uppercase">{translate("Catálogo en preparación")}</h3>
                        <p className="mt-2 text-slate-500">{translate("Publicaremos aquí los productos disponibles cuando estén confirmados.")}</p>
                    </div>
                ) : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                    {products.map(product => (
                        <div
                            key={product.id}
                            id={"shop-product-" + product.id}
                            role="group"
                            aria-label={product.name}
                            tabIndex={-1}
                            className="grid min-w-0 scroll-mt-24 rounded-2xl focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-4"
                        >
                            <ProductCard product={product} />
                        </div>
                    ))}
                </div>}

                <Catalog products={products}>
                    <Button type="button" className="mt-16 w-full h-14 bg-primary text-navy font-heading font-bold uppercase tracking-wider rounded-2xl md:hidden">
                        {translate("Ver Catálogo Completo")}
                    </Button>
                </Catalog>
            </div>
        </section>
    )
}
