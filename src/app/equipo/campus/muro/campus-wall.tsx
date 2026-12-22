'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { WallCarousel } from '@/components/portal/wall-carousel'
import { WallPhotoPicker, appendWallPhotos, type WallSelection } from '@/components/portal/wall-photo-picker'
import { publishWallAlbum } from '@/app/actions/wall-album'
import { publishCampusPhoto, removeCampusPhoto } from '@/app/actions/campus-wall'

type Photo = { id: string; body: string; date: string; urls: (string | null)[] }

export function CampusWall({ photos, page }: { photos: Photo[]; page: number }) {
  const router = useRouter()
  const lock = useRef(false)
  const [selection, setSelection] = useState<WallSelection>({ id: '', files: [] })
  const count = selection.files.length
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [authorized, setAuthorized] = useState(false)

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || !count || !authorized) return
    lock.current = true
    const form = event.currentTarget
    const fields = new FormData(form)
    setBusy(true)
    setMessage('Preparando las fotos…')
    try {
      fields.set('source', 'campus')
      fields.set('authorized', 'yes')
      fields.set('body', [fields.get('title'), fields.get('description')].filter(Boolean).join('\n\n'))
      await appendWallPhotos(fields, selection)
      setMessage('Publicando en el Muro Academy…')
      const result = count > 1 ? await publishWallAlbum(fields) : await publishCampusPhoto(fields)
      if (result.error) { setMessage(result.error); return }
      setSelection({ id: '', files: [] })
      form.reset()
      setAuthorized(false)
      setMessage(count > 1 ? `Carrusel publicado con ${count} fotos.` : 'Foto publicada.')
      if (page > 1) router.replace('/equipo/campus/muro')
      else router.refresh()
    } catch {
      setMessage('No se pudo confirmar la publicación. Revisa las fotos y vuelve a intentarlo.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (lock.current || !confirm('¿Eliminar la publicación y todas sus fotos del Muro Academy?')) return
    lock.current = true
    setBusy(true)
    try {
      const result = await removeCampusPhoto(id)
      setMessage(result.error || result.warning || 'Publicación eliminada del muro.')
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
        <p className="text-sm text-slate-600">Las fotos se compartirán juntas en una publicación visible para todas las familias de Academy.</p>
        <label className="block font-semibold">Título
          <input required minLength={2} maxLength={120} name="title" defaultValue="Campus Academy" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <label className="block font-semibold">Descripción (opcional)
          <textarea maxLength={1350} rows={2} name="description" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <WallPhotoPicker files={selection.files} disabled={busy}
          onChange={next => { setSelection(next); setAuthorized(false); setMessage('') }} />
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" required checked={authorized}
          onChange={event => setAuthorized(event.target.checked)} className="mt-0.5 size-5 shrink-0" />
          He comprobado que todas las personas que aparecen tienen autorización para compartir su imagen en el Muro Academy.</label>
        <button disabled={!count || !authorized || busy} className="w-full rounded-xl bg-gold p-3 font-bold text-navy disabled:opacity-50">
          {count > 1 ? `Publicar carrusel de ${count} fotos` : 'Publicar foto'}
        </button>
      </fieldset>
    </form>
    <p role="status" className="font-semibold text-navy">{message}</p>
    <h2 className="text-2xl font-bold">Mis fotos publicadas</h2>
    {!photos.length && <p>Todavía no hay fotos en esta página.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map(photo => <article key={photo.id} className="min-w-0 rounded-2xl border bg-white p-3 shadow-sm">
        {photo.urls.length > 1 ? <WallCarousel urls={photo.urls}/> : photo.urls[0] && <img loading="lazy" src={photo.urls[0]} alt="Foto de Campus" className="aspect-video w-full rounded-xl bg-slate-50 object-contain" />}
        <p className="my-3 whitespace-pre-wrap break-words">{photo.body}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <time dateTime={photo.date}>{new Date(photo.date).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })}</time>
          <button type="button" disabled={busy} onClick={() => remove(photo.id)} className="flex min-h-11 items-center gap-2 font-semibold text-red-700"><Trash2 size={16}/>Eliminar publicación</button>
        </div>
      </article>)}
    </div>
  </>
}
