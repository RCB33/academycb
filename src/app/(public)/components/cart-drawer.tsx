"use client"
import * as Dialog from '@radix-ui/react-dialog'
import { useViewOnly } from '@/components/admin/view-only'
import { useT } from '@/lib/i18n/client'


import { useCart } from "@/context/cart-context"
import { X, ShoppingBag, Trash2, Plus, Minus, ClipboardCheck, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useEffect, useRef, useState } from "react"
import { submitOrderJson } from "@/app/actions/shop"
import { payForCart, storeCardMode } from "@/app/actions/store-payment"
import { toast } from "sonner"
import Link from "next/link"

export default function CartDrawer() {
    const translate = useT()

    const {
        items: cart,
        isCartOpen,
        setIsCartOpen,
        removeFromCart: removeItem,
        updateQuantity,
        cartTotal: totalPrice,
        cartCount: totalItems,
        clearCart, refreshAvailability, stockChecking
    } = useCart()

    const [isCheckout, setIsCheckout] = useState(false)
    const [loading, setLoading] = useState(false)
    const inFlight = useRef(false)
    const [orderError, setOrderError] = useState('')
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: ''
    })

    const [cardMode,setCardMode] = useState<'test'|'live'|null|undefined>(undefined)
    useEffect(() => {
        if (!isCartOpen) return
        let current = true
        setCardMode(undefined)
        storeCardMode().then(mode=>{if(current)setCardMode(mode)}).catch(()=>{if(current)setCardMode(null)})
        return () => {current=false}
    }, [isCartOpen])
    const viewOnly = useViewOnly()
    if (viewOnly || !isCartOpen) return null

    function closeDrawer() {
        setIsCheckout(false)
        setOrderError('')
        setIsCartOpen(false)
    }

    const handleCheckout = async (e: React.FormEvent) => {
        e.preventDefault()
        if (inFlight.current) return
        inFlight.current = true; setLoading(true); setOrderError('')

        try {
            const intent = JSON.stringify({ name: formData.name.trim(), email: formData.email.trim().toLowerCase(), phone: formData.phone.trim(), items: cart.map(i => [i.product_id, i.size, i.quantity]) })
            const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(intent)))].map(n => n.toString(16).padStart(2, '0')).join('')
            let previous: { digest?: string; key?: string } = {}
            try { previous = JSON.parse(sessionStorage.getItem('academy_order_attempt') || '{}') } catch { /* Invalid local attempt. */ }
            const retry = previous.digest === digest && !!previous.key
            if (!retry && !await refreshAvailability()) return
            const requestKey = retry ? previous.key! : crypto.randomUUID()
            sessionStorage.setItem('academy_order_attempt', JSON.stringify({ digest, key: requestKey }))
            const result = await (cardMode ? payForCart : submitOrderJson)({
                request_key: requestKey,
                customer_name: formData.name,
                customer_email: formData.email,
                customer_phone: formData.phone,
                items: cart.map(item => ({
                    product_id: item.product_id,
                    quantity: item.quantity,
                    size: item.size
                }))
            })

            if (result.success) {
                sessionStorage.removeItem('academy_order_attempt')
                if ('url' in result && typeof result.url==='string') {
                    clearCart()
                    window.location.assign(result.url)
                    return
                }
                toast.success(`${translate("Solicitud de pedido recibida")} · ${String('orderId' in result ? result.orderId : '').slice(0,8).toUpperCase()}`)
                clearCart()
                setIsCartOpen(false)
                setIsCheckout(false)
            } else {
                setOrderError(result.error || "No se pudo confirmar el pedido.")
                await refreshAvailability()
            }
        } catch {
            setOrderError("No se pudo confirmar el resultado. Pulsa de nuevo Enviar solicitud con los mismos datos: el pedido no se duplicará.")
        } finally {
            inFlight.current = false; setLoading(false)
        }
    }

    return (
        <Dialog.Root open={isCartOpen} onOpenChange={open => { if (!open) closeDrawer() }}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-[100] bg-navy/60 backdrop-blur-sm" />
                <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-[101] flex w-full max-w-md flex-col bg-white pt-[env(safe-area-inset-top)] shadow-2xl animate-in slide-in-from-right motion-reduce:animate-none">
                    <div className="flex min-h-0 flex-1 flex-col">
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b">
                            <div className="flex items-center gap-2">
                                <ShoppingBag className="h-5 w-5 text-primary" />
                                <Dialog.Title className="text-xl font-heading font-bold text-navy uppercase tracking-tight">
                                    {translate(isCheckout ? 'Revisar pedido' : `Tu Carrito (${totalItems})`)}
                                </Dialog.Title>
                            </div>
                            <button
                                onClick={closeDrawer}
                                aria-label={translate("Cerrar carrito")}
                                className="min-h-11 min-w-11 p-2 rounded-full hover:bg-gray-100 transition-colors"
                            >
                                <X className="h-6 w-6 text-gray-500" />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="flex-1 overflow-y-auto py-6 px-6">
                            {translate(cart.length === 0 ? (
                                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                                    <div className="w-20 h-20 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                                        <ShoppingBag className="h-10 w-10 text-gray-300" />
                                    </div>
                                    <h3 className="text-xl font-heading font-bold text-navy uppercase mb-2">{translate("Tu carrito está vacío")}</h3>
                                    <p className="text-gray-500 mb-8 max-w-[200px]">{translate("¡Añade algo de equipación para empezar!")}</p>
                                    <Button
                                        onClick={closeDrawer}
                                        className="bg-navy hover:bg-navy-light text-white font-heading font-bold uppercase px-8"
                                    >
                                        {translate("Seguir comprando")}</Button>
                                </div>
                            ) : isCheckout ? (
                                // CHECKOUT FORM
                                <form id="checkout-form" onSubmit={handleCheckout} className="space-y-6">
                                    <div className="space-y-4">
                                        <div>
                                            <Label htmlFor="name">{translate("Nombre Completo")}</Label>
                                            <Input
                                                id="name"
                                                required
                                                minLength={2}
                                                maxLength={120}
                                                placeholder={translate("Ej. Juan Pérez")}
                                                value={formData.name}
                                                onChange={e => setFormData({ ...formData, name: e.target.value })}
                                            />
                                        </div>
                                        <div>
                                            <Label htmlFor="email">{translate("Email")}</Label>
                                            <Input
                                                id="email"
                                                type="email"
                                                required
                                                maxLength={200}
                                                placeholder={translate("juan@ejemplo.com")}
                                                value={formData.email}
                                                onChange={e => setFormData({ ...formData, email: e.target.value })}
                                            />
                                        </div>
                                        <div>
                                            <Label htmlFor="phone">{translate("Teléfono")}</Label>
                                            <Input
                                                id="phone"
                                                type="tel"
                                                required
                                                minLength={6}
                                                maxLength={30}
                                                placeholder={translate("+34 600 000 000")}
                                                value={formData.phone}
                                                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                                            />
                                        </div>
                                    </div>

                                    <div className="bg-gray-50 p-4 rounded-lg space-y-2 text-sm text-gray-600">
                                        <div className="flex justify-between">
                                            <span>{translate("Subtotal")}</span>
                                            <span>{translate(totalPrice.toFixed(2))}{translate("€")}</span>
                                        </div>
                                        <div className="flex justify-between font-bold text-navy text-base pt-2 border-t">
                                            <span>{translate("Total estimado")}</span>
                                            <span>{translate(totalPrice.toFixed(2))}{translate("€")}</span>
                                        </div>
                                    </div>
                                    <label className="flex items-start gap-2 text-xs text-gray-600">
                                        <input type="checkbox" required className="mt-0.5 h-4 w-4" />
                                        <span>{translate("He leído la ")}<Link href="/privacidad" className="font-medium text-blue-700 underline">{translate("política de privacidad")}</Link> {translate(" y las ")}<Link href="/terminos" className="font-medium text-blue-700 underline">{translate("condiciones")}</Link>{translate(".")}</span>
                                    </label>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="w-full"
                                        onClick={() => setIsCheckout(false)}
                                    >
                                        {translate("Volver al carrito")}</Button>
                                </form>
                            ) : (
                                // ITEMS LIST
                                <div className="space-y-6">
                                    {translate(cart.map((item) => (
                                        <div key={item.id} className="flex gap-4 items-center">
                                            <div className="relative h-16 w-16 shrink-0 sm:h-24 sm:w-24 rounded-2xl overflow-hidden bg-gray-100 border">
                                                <img
                                                    src={item.image_url || '/logo-academy.png'}
                                                    alt={translate(item.name)}
                                                    className="h-full w-full object-cover"
                                                />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex justify-between mb-1">
                                                    <h3 className="text-base font-heading font-bold text-navy uppercase break-words pr-2">{translate(item.name)}</h3>
                                                    <span className="shrink-0 font-heading font-bold text-primary">{translate(item.price.toFixed(2))}{translate("€")}</span>
                                                </div>
                                                <p className="mt-1 break-words text-sm text-slate-600">{translate(item.variant_type === 'color' ? 'Color' : 'Talla')}: {item.size}</p>
                                                <div className="flex flex-wrap items-center gap-2 mt-3">
                                                    <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden">
                                                        <button
                                                            disabled={loading}
                                                            aria-label={translate("Reducir cantidad")}
                                                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                                            className="grid size-11 place-items-center border-r text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                                                        >
                                                            <Minus aria-hidden className="size-4" />
                                                        </button>
                                                        <span className="px-3 text-sm font-bold text-navy w-8 text-center">{translate(item.quantity)}</span>
                                                        <button
                                                            disabled={loading || item.quantity >= Math.min(item.availableStock ?? 0, 20)}
                                                            aria-label={translate("Aumentar cantidad")}
                                                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                                            className="grid size-11 place-items-center border-l text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                                                        >
                                                            <Plus aria-hidden className="size-4" />
                                                        </button>
                                                    </div>
                                                    <button
                                                        disabled={loading}
                                                        aria-label={translate("Quitar artículo")}
                                                        onClick={() => removeItem(item.id)}
                                                        className="grid size-11 place-items-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
                                                    >
                                                        <Trash2 className="h-5 w-5" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )))}
                                </div>
                            ))}
                        </div>

                        {orderError && <p role="alert" className="mx-6 rounded-lg bg-red-50 p-3 text-sm text-red-700">{translate(orderError)}</p>}
                        {cart.some(i => i.availableStock !== undefined && i.quantity > i.availableStock) && <p role="alert" className="mx-6 py-2 text-sm text-red-700">{translate("Hay opciones sin suficientes unidades. Reduce la cantidad o quita el artículo agotado.")}</p>}
                        {/* Footer / Checkout */}
                        {translate(cart.length > 0 && (
                            <div className="bg-gray-50 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t font-heading">
                                {translate(!isCheckout ? (
                                    <>
                                        <div className="flex justify-between text-base font-bold text-navy mb-1 uppercase tracking-tight">
                                            <span>{translate("Subtotal")}</span>
                                            <span>{translate(totalPrice.toFixed(2))}{translate("€")}</span>
                                        </div>
                                        <p role="status" className="mb-6 font-sans text-sm text-gray-600">
                                            {cardMode === undefined
                                                ? translate("Consultando las opciones de pago…")
                                                : cardMode
                                                    ? translate("Elige tus prendas y paga con tarjeta en Stripe. Recibirás por correo el detalle del pedido.")
                                                    : translate("Al enviar se reservarán las unidades disponibles. La academia coordinará la entrega y el pago; enviar el pedido no realiza ningún cargo.")}
                                        </p>
                                        <Button
                                            onClick={async () => { if (await refreshAvailability() || sessionStorage.getItem('academy_order_attempt')) { setOrderError(''); setIsCheckout(true) } }}
                                            disabled={stockChecking || loading}
                                            className="w-full h-14 bg-navy hover:bg-navy-light text-white font-bold uppercase tracking-wider rounded-2xl shadow-xl flex items-center justify-center gap-3"
                                        >
                                            <ClipboardCheck className="h-5 w-5" /> {translate("Revisar pedido")}</Button>
                                    </>
                                ) : (
                                    <Button
                                        form="checkout-form"
                                        type="submit"
                                        disabled={loading || stockChecking || cardMode===undefined}
                                        className="w-full h-14 bg-primary hover:bg-primary-dark text-white font-bold uppercase tracking-wider rounded-2xl shadow-xl flex items-center justify-center gap-3"
                                    >
                                        {translate(loading || stockChecking ? <Loader2 className="h-5 w-5 animate-spin" /> : cardMode ? (cardMode==='test' ? "Probar pago con tarjeta" : "Pagar con tarjeta") : "Enviar solicitud")}
                                    </Button>
                                ))}
                            </div>
                        ))}
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
