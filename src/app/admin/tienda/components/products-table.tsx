'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, EyeOff, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { upsertProduct, hideProduct } from '@/app/actions/admin-shop'
import { SizeGuide } from '@/components/portal/size-guide'
import { sizeGuideFileError, SIZE_GUIDE_TYPES, standardClothingSizes } from '@/lib/size-guide'
import { createClient } from '@/lib/supabase/client'
import { categories, displayProduct, sortCatalog, type Category } from '@/lib/shop-display'
import { productSchema, type StoreProduct } from '@/lib/store-inventory'

type SizeRow = { size: string; stock: string }
const defaultSizeRows = () => standardClothingSizes.map(size => ({ size, stock: '0' }))
const emptyForm = { catalog_name: '', catalog_category: '' as Category | '', catalog_position: '', id: undefined as string | undefined, updated_at: undefined as string | undefined, name: '', description: '', price: '', image_url: '', size_guide_url: null as string | null, variant_type: 'size' as 'size' | 'color', is_active: true }
export function ProductsTable({ products }: { products: StoreProduct[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [search, setSearch] = useState('')
  const [form, setForm] = useState(emptyForm)
  const color = form.variant_type === 'color'
  const optionLabel = color ? 'Color' : 'Talla'
  const [sizes, setSizes] = useState<SizeRow[]>(defaultSizeRows)
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState(''), [mode, setMode] = useState<'file' | 'url'>('file')
  const [guideFile, setGuideFile] = useState<File | null>(null)
  const guideInput = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)
  const reusableGuides = products.filter((p, index, list) => p.size_guide_url && list.findIndex(other => other.size_guide_url === p.size_guide_url) === index)
  function edit(product?: StoreProduct) {
    setForm(product ? {
      catalog_name: product.catalog_name || '', catalog_category: product.catalog_category || '',
      catalog_position: product.catalog_position?.toString() || '', id: product.id, updated_at: product.updated_at, name: product.name, description: product.description || '', price: String(product.price), image_url: product.image_url || '', size_guide_url: product.size_guide_url || null, variant_type: product.variant_type || 'size', is_active: !!product.is_active } : emptyForm)
    setSizes(product ? Object.entries(product.stock_by_size || {}).map(([size, stock]) => ({ size, stock: String(stock) })) : defaultSizeRows())
    setGuideFile(null); setFile(null); setPreview(''); setMode('file'); setError(''); setOpen(true)
  }
  function chooseFile(next?: File) {
    if (!next) return
    if (!['image/jpeg','image/png','image/webp'].includes(next.type) || next.size > 10 * 1024 * 1024) { setError('Usa una foto JPG, PNG o WebP de hasta 10 MB.'); return }
    setFile(next); setError('')
    const reader = new FileReader(); reader.onload = () => setPreview(String(reader.result)); reader.readAsDataURL(next)
  }
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (inFlight.current) return
    const labels = sizes.map(row => row.size.trim())
    if (new Set(labels.map(s => s.toLowerCase())).size !== labels.length || sizes.some(row => !/^\d+$/.test(row.stock))) { setError('Cada opción debe ser distinta y sus unidades un número entero desde cero.'); return }
    const stock_by_size = Object.fromEntries(sizes.map(row => [row.size.trim(), Number(row.stock)]))
    const payload = { ...form,
      catalog_name: form.catalog_name.trim() || null, catalog_category: form.catalog_category || null,
      catalog_position: form.catalog_position ? Number(form.catalog_position) : null,
      price: form.price === '' ? NaN : Number(form.price), stock_by_size }
    const validation = productSchema.safeParse({ ...payload, image_url: mode === 'file' && file ? 'https://upload.invalid/photo.jpg' : form.image_url })
    if (!validation.success) { setError(validation.error.issues[0]?.message || 'Revisa los datos del producto.'); return }
    inFlight.current = true; setBusy(true); setError('')
    let uploaded: string | null = null, uploadedGuide: string | null = null
    const supabase = createClient()
    try {
      if (mode === 'file' && file) {
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
        uploaded = `products/${crypto.randomUUID()}.${ext}`
        const { error: uploadError } = await supabase.storage.from('product-images').upload(uploaded, file, { upsert: false, contentType: file.type })
        if (uploadError) throw new Error('No se pudo subir la foto. Vuelve a intentarlo.')
        payload.image_url = supabase.storage.from('product-images').getPublicUrl(uploaded).data.publicUrl
      }
      if (guideFile) {
        const guideError = sizeGuideFileError(guideFile)
        if (guideError) throw new Error(guideError)
        uploadedGuide = `guides/${crypto.randomUUID()}.${SIZE_GUIDE_TYPES[guideFile.type]}`
        const { error: uploadError } = await supabase.storage.from('size-guides').upload(uploadedGuide, guideFile, { upsert: false, contentType: guideFile.type })
        if (uploadError) throw new Error('No se pudo subir la guía de tallas. Vuelve a intentarlo.')
        payload.size_guide_url = supabase.storage.from('size-guides').getPublicUrl(uploadedGuide).data.publicUrl
      }
      const result = await upsertProduct(payload)
      if (!result.success) {
        if (uploaded) await supabase.storage.from('product-images').remove([uploaded])
        if (uploadedGuide) await supabase.storage.from('size-guides').remove([uploadedGuide])
        router.refresh(); throw new Error(result.error)
      }
      toast.success('Producto guardado'); setOpen(false); router.refresh()
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar. Revisa el catálogo antes de reintentar.') }
    finally { inFlight.current = false; setBusy(false) }
  }
  async function hide(product: StoreProduct) {
    if (!confirm(`¿Ocultar «${product.name}» de la tienda? Los pedidos se conservan.`)) return
    const result = await hideProduct(product.id)
    if (result.success) { toast.success('Producto oculto'); router.refresh() } else toast.error(result.error)
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-3"><Input aria-label="Buscar producto" placeholder="Buscar producto…" value={search} onChange={e => setSearch(e.target.value)} className="max-w-sm bg-white" /><Button onClick={() => edit()} className="bg-gold text-navy"><Plus className="mr-2 h-4 w-4" />Añadir producto</Button></div>
    <p className="text-sm text-slate-600">Configura ropa por tallas y accesorios por colores, con unidades disponibles para cada opción. Los pedidos las reservan al enviarse; cancelar un pedido sin cobros devuelve sus unidades. Para ropa sin tallas, usa «Única».</p>
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{sortCatalog(products).filter(p => [p.name, displayProduct(p).title].some(title => title.toLowerCase().includes(search.toLowerCase()))).map(product => <article key={product.id} className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      {/* Uploaded and externally linked product images use the same rendering. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={product.image_url || '/logo-academy.png'} alt={product.name} className="aspect-[4/3] w-full object-cover" />
      <div className="space-y-3 p-4"><div className="flex justify-between gap-3"><h3 className="font-bold">{product.name}</h3><strong>{Number(product.price).toFixed(2)} €</strong></div><p className="text-sm text-slate-600">{product.description}</p>
        <p className="text-sm font-semibold text-navy">{displayProduct(product).title} · {categories[displayProduct(product).category]} · Posición {displayProduct(product).position}</p>
        {!product.is_active && <p className="font-semibold text-amber-800">Oculto en la tienda</p>}
        <div className="flex flex-wrap gap-2">{Object.entries(product.stock_by_size || {}).map(([size, stock]) => <span key={size} className={`rounded-lg px-2 py-1 text-sm ${stock > 0 ? 'bg-slate-100' : 'bg-red-50 text-red-700'}`}>{size}: {stock > 0 ? `${stock} ud.` : 'agotada'}</span>)}</div>
        <p className="text-xs font-semibold text-slate-500">{product.variant_type === 'color' ? 'Accesorio · colores' : 'Ropa · tallas'}</p>{product.variant_type !== 'color' && <SizeGuide url={product.size_guide_url} productName={product.name} />}
        <p className="text-sm">Total disponible: <strong>{product.stock}</strong></p>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => edit(product)}><Pencil className="mr-2 h-4 w-4" />Editar</Button>{product.is_active && <Button variant="outline" onClick={() => hide(product)}><EyeOff className="mr-2 h-4 w-4" />Ocultar</Button>}</div>
      </div>
    </article>)}</div>
    {!products.length && <p className="rounded-xl border border-dashed p-8 text-center text-slate-500">Añade el primer producto para abrir el catálogo.</p>}
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value) }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{form.id ? 'Editar producto' : 'Nuevo producto'}</DialogTitle><DialogDescription>Foto, precio y existencias por talla o color.</DialogDescription></DialogHeader>
      <form onSubmit={save} className="space-y-5"><fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
        <label className="block space-y-2"><span className="font-semibold">Título del producto</span><Input required maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <fieldset className="grid gap-3 rounded-xl border bg-slate-50 p-4 sm:grid-cols-2">
          <legend className="px-1 font-bold">Presentación en la tienda</legend>
          <label className="space-y-1 sm:col-span-2"><span>Nombre corto</span>
            <Input placeholder="Automático según el título" maxLength={60} value={form.catalog_name} onChange={e=>setForm({...form,catalog_name:e.target.value})} />
          </label>
          <label className="grid gap-1"><span>Categoría</span>
            <select className="rounded-md border bg-white p-2" value={form.catalog_category} onChange={e=>setForm({...form,catalog_category:e.target.value as Category | ''})}>
              <option value="">Automática</option>
              {Object.entries(categories).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1"><span>Posición</span>
            <Input type="number" placeholder="Automática" min={1} max={999} step={1} value={form.catalog_position} onChange={e=>setForm({...form,catalog_position:e.target.value})}/>
          </label>
          <p className="text-xs text-slate-600 sm:col-span-2">Usa 1 para mostrarlo primero. El nombre corto solo aparece en el catálogo. Los pedidos mantienen el título completo.</p>
        </fieldset>
        <label className="block space-y-2"><span className="font-semibold">Descripción</span><Textarea maxLength={1000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        <label className="block space-y-2"><span className="font-semibold">Precio (€)</span><Input required type="number" min="0" max="100000" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></label>
        <label className="block space-y-2"><span className="font-semibold">Tipo de producto</span><select aria-label="Tipo de producto" className="min-h-11 w-full rounded-lg border bg-white px-3" value={form.variant_type} onChange={e => { const variant_type=e.target.value as 'size'|'color'; setForm({...form,variant_type}); if(!form.id && sizes.every(r=>r.stock==='0')) setSizes(variant_type==='color'?[{size:'',stock:'0'}]:defaultSizeRows()); }}><option value="size">Ropa · elegir talla</option><option value="color">Accesorio · elegir color</option></select></label>
        <div className="space-y-3"><h3 className="font-semibold">Existencias por {color ? 'color' : 'talla'}</h3><div className="grid grid-cols-[1fr_1fr_44px] gap-2 text-sm text-slate-500"><span>{optionLabel}</span><span>Unidades disponibles</span></div>
          {sizes.map((row, index) => <div key={index} className="grid grid-cols-[1fr_1fr_44px] gap-2"><Input aria-label={`${optionLabel} ${index + 1}`} required maxLength={80} placeholder={color ? "Azul marino, rojo…" : "S, M, 10 años…"} value={row.size} onChange={e => setSizes(sizes.map((r, i) => i === index ? { ...r, size: e.target.value } : r))} /><Input aria-label={`Unidades de ${row.size || `${optionLabel.toLowerCase()} ${index + 1}`}`} required type="number" min="0" max="100000" step="1" value={row.stock} onChange={e => setSizes(sizes.map((r, i) => i === index ? { ...r, stock: e.target.value } : r))} /><Button type="button" variant="outline" disabled={sizes.length === 1} aria-label={`Quitar ${optionLabel.toLowerCase()} ${row.size}`} onClick={() => setSizes(sizes.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button></div>)}
          <Button type="button" variant="outline" disabled={sizes.length >= 20} onClick={() => setSizes([...sizes, { size: '', stock: '0' }])}>Añadir {color ? 'color' : 'talla'}</Button><p className="text-xs text-slate-500">Pon 0 para dejar una opción agotada. El total se calcula automáticamente.</p>
        </div>
        <div className="space-y-3"><p className="font-semibold">Foto del producto</p><div className="flex gap-2"><Button type="button" variant={mode === 'file' ? 'default' : 'outline'} onClick={() => setMode('file')}>Subir foto</Button><Button type="button" variant={mode === 'url' ? 'default' : 'outline'} onClick={() => setMode('url')}>Usar enlace</Button></div>
          {mode === 'file' ? <input aria-label="Subir foto del producto" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => chooseFile(e.target.files?.[0])} className="block w-full text-sm" /> : <Input aria-label="Enlace de la foto" type="url" placeholder="https://…" value={form.image_url} onChange={e => setForm({ ...form, image_url: e.target.value })} />}
          {(preview || form.image_url) && <img src={mode === 'file' && preview ? preview : form.image_url} alt="Vista previa del producto" className="h-32 w-32 rounded-xl object-cover" />}
          <p className="text-xs text-slate-500">JPG, PNG o WebP, máximo 10 MB. Al editar puedes conservar la foto actual.</p>
        </div>
        {!color && <section className="space-y-3 rounded-xl border border-gold/30 bg-gold/5 p-4" aria-label="Guía de tallas del producto">
          <h3 className="font-semibold text-navy">Guía de tallas <span className="font-normal text-slate-500">(opcional)</span></h3>
          <p className="text-sm text-slate-600">Las familias podrán consultarla junto al selector de talla. Usa un cuadro con las medidas legibles.</p>
          <input ref={guideInput} aria-label="Añadir guía de tallas" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="block w-full text-sm" onChange={e => {
            const next = e.target.files?.[0]
            if (!next) return
            const error = sizeGuideFileError(next)
            if (error) { setGuideFile(null); setError(error); e.target.value = ''; return }
            setGuideFile(next); setError('')
          }} />
          <p className="text-xs text-slate-500">JPG, PNG, WebP o PDF · máximo 5 MB.</p>
          {reusableGuides.length > 0 && <label className="block space-y-2 text-sm"><span>O reutilizar la guía de otra prenda</span><select aria-label="Reutilizar guía de tallas" className="min-h-11 w-full rounded-lg border bg-white px-3" value={!guideFile ? form.size_guide_url || '' : ''} onChange={e => { setForm({ ...form, size_guide_url: e.target.value || null }); setGuideFile(null); if (guideInput.current) guideInput.current.value = '' }}><option value="">Sin guía seleccionada</option>{reusableGuides.map(product => <option key={product.id} value={product.size_guide_url!}>{product.name}</option>)}</select></label>}
          {guideFile ? <p className="break-all text-sm font-medium">Lista para guardar: {guideFile.name}</p> : <SizeGuide url={form.size_guide_url} productName={form.name || 'Producto'} />}
          {(guideFile || form.size_guide_url) && <Button type="button" variant="outline" onClick={() => { setGuideFile(null); setForm({ ...form, size_guide_url: null }); if (guideInput.current) guideInput.current.value = '' }}>Quitar guía de este producto</Button>}
        </section>}
        <label className="flex items-center gap-3"><input type="checkbox" checked={form.is_active} onChange={e => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5" />Visible en la tienda</label>
      </fieldset>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-3"><Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" disabled={busy} className="bg-gold text-navy">{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar producto</Button></div></form>
    </DialogContent></Dialog>
  </div>
}
