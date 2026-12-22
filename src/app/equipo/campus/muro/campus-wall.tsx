'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Images, Trash2, X } from 'lucide-react'
import { publishCampusPhoto, removeCampusPhoto } from '@/app/actions/campus-wall'

type Photo = { id: string; body: string; date: string; url: string | null }
type Selection = { id: string; file: File; error?: string }

function Preview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const preview = URL.createObjectURL(file)
    if (image.current) image.current.src = preview
    return () => URL.revokeObjectURL(preview)
  }, [file])
  return <img ref={image} alt={file.name} loading="lazy" className="aspect-square w-full rounded-xl object-cover" />
}

// Keep each request below the server action limit, even with large phone photos.
async function preparePhoto(file: File) {
  if (file.size <= 3 * 1024 * 1024 && ['image/jpeg','image/webp','image/png'].includes(file.type)) return file
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const context = canvas.getContext('2d')
    if (!context) throw new Error()
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    if (!blob) throw new Error()
    return new File([blob], 'campus.jpg', { type: blob.type })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function CampusWall({ photos, page }: { photos: Photo[]; page: number }) {
  const router = useRouter()
  const lock = useRef(false)
  const [queue, setQueue] = useState<Selection[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [authorized, setAuthorized] = useState(false)

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || !queue.length || !authorized) return
    lock.current = true
    const form = event.currentTarget
    const fields = new FormData(form)
    const failed: Selection[] = []
    setBusy(true)
    try {
      for (const [index, item] of queue.entries()) {
        setMessage(`Publicando foto ${index + 1} de ${queue.length}…`)
        let photo: File
        try {
          photo = await preparePhoto(item.file)
        } catch {
          failed.push({ ...item, error: 'No se pudo leer. Prueba con una copia en JPG.' })
          continue
        }
        try {
          const data = new FormData()
          data.set('id', item.id)
          data.set('title', String(fields.get('title')))
          data.set('description', String(fields.get('description')))
          data.set('authorized', 'yes')
          data.set('photo', photo)
          const result = await publishCampusPhoto(data)
          if (result.error) failed.push({ ...item, error: result.error })
        } catch {
          failed.push({ ...item, error: 'Comprueba la conexión y vuelve a intentarlo.' })
        }
      }
      setQueue(failed)
      const count = queue.length - failed.length
      setMessage(`Fotos publicadas: ${count} de ${queue.length}.` + (failed.length ? ' Puedes reintentar las pendientes.' : ''))
      if (!failed.length) {
        form.reset()
        setAuthorized(false)
      }
      if (count && page > 1) router.replace('/equipo/campus/muro')
      else router.refresh()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (lock.current || !confirm('¿Eliminar esta foto y su publicación del Muro Academy?')) return
    lock.current = true
    setBusy(true)
    try {
      const result = await removeCampusPhoto(id)
      setMessage(result.error || result.warning || 'Foto eliminada del muro.')
      router.refresh()
    } catch {
      setMessage('Comprueba la conexión y actualiza la página para ver si se ha retirado la foto.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <>
    <form onSubmit={publish} className="rounded-2xl border bg-white p-5 shadow-sm">
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <legend className="text-xl font-bold">Publicar fotos de Campus</legend>
        <p className="text-sm text-slate-600">Cada foto se publicará por separado con el mismo texto y será visible para todas las familias de Academy.</p>
        <label className="block font-semibold">Título
          <input required minLength={2} maxLength={120} name="title" defaultValue="Campus Academy" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <label className="block font-semibold">Descripción (opcional)
          <textarea maxLength={1350} rows={2} name="description" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 font-bold text-navy focus-within:ring-2 focus-within:ring-gold">
          <Images aria-hidden="true" /> {queue.length ? 'Añadir más fotos' : 'Seleccionar fotos'}
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only"
            onChange={event => {
              const files = Array.from(event.target.files || [])
              if (!files.length) return
              const added = files.map(file => ({ id: crypto.randomUUID(), file }))
              setQueue(old => [...old, ...added.filter(item => !old.some(({ file }) =>
                file.name === item.file.name && file.size === item.file.size && file.lastModified === item.file.lastModified))])
              event.target.value = ''
              setAuthorized(false)
              setMessage('')
            }} />
        </label>
        {!!queue.length && <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {queue.map(item => <li key={item.id} className="relative min-w-0">
            <Preview file={item.file} />
            <button type="button" className="absolute right-1 top-1 rounded-full bg-navy p-2 text-white" aria-label={`Quitar ${item.file.name}`}
              onClick={() => setQueue(old => old.filter(entry => entry.id !== item.id))}><X size={20}/></button>
            {item.error && <p className="break-words text-sm text-red-700">{item.file.name} · {item.error}</p>}
          </li>)}
        </ul>}
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" required checked={authorized}
          onChange={event => setAuthorized(event.target.checked)} className="mt-0.5 size-5 shrink-0" />
          He comprobado que todas las personas que aparecen tienen autorización para compartir su imagen en el Muro Academy.</label>
        <button disabled={!queue.length || !authorized || busy} className="w-full rounded-xl bg-gold p-3 font-bold text-navy disabled:opacity-50">
          {queue.length ? `Publicar ${queue.length} ${queue.length === 1 ? 'foto' : 'fotos'}` : 'Publicar fotos'}
        </button>
      </fieldset>
    </form>
    <p role="status" className="font-semibold text-navy">{message}</p>
    <h2 className="text-2xl font-bold">Mis fotos publicadas</h2>
    {!photos.length && <p>Todavía no hay fotos en esta página.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map(photo => <article key={photo.id} className="min-w-0 rounded-2xl border bg-white p-3 shadow-sm">
        {photo.url && <img loading="lazy" src={photo.url} alt="Foto de Campus" className="aspect-video w-full rounded-xl bg-slate-50 object-contain" />}
        <p className="my-3 whitespace-pre-wrap break-words">{photo.body}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <time dateTime={photo.date}>{new Date(photo.date).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })}</time>
          <button type="button" disabled={busy} onClick={() => remove(photo.id)} className="flex min-h-11 items-center gap-2 font-semibold text-red-700"><Trash2 size={16}/>Eliminar foto</button>
        </div>
      </article>)}
    </div>
  </>
}
