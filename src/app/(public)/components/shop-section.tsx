"use client"
import { useT } from '@/lib/i18n/client'


import { ProductCard } from "@/components/portal/product-card"
import { Button } from "@/components/ui/button"
import { ArrowRight } from "lucide-react"
import Link from "next/link"
import type { StoreProduct } from "@/lib/public-catalog"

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
                    <Button asChild variant="outline" className="hidden md:flex border-2 border-primary text-primary hover:bg-primary hover:text-white font-heading font-bold uppercase tracking-wider h-12 px-8">
                        <Link href="/tienda">{translate("Ver Catálogo Completo ")}<ArrowRight className="ml-2 h-5 w-5" /></Link>
                    </Button>
                </div>

                {translate(products.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
                        <h3 className="font-heading text-2xl font-bold text-navy uppercase">{translate("Catálogo en preparación")}</h3>
                        <p className="mt-2 text-slate-500">{translate("Publicaremos aquí los productos disponibles cuando estén confirmados.")}</p>
                    </div>
                ) : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                    {translate(products.map((product) => (
                        <ProductCard key={product.id} product={product} />
                    )))}
                </div>)}

                <div className="mt-16 md:hidden">
                    <Button asChild className="w-full h-14 bg-primary text-white font-heading font-bold uppercase tracking-wider rounded-2xl">
                        <Link href="/tienda">{translate("Ver Catálogo Completo")}</Link>
                    </Button>
                </div>
            </div>
        </section>
    )
}
