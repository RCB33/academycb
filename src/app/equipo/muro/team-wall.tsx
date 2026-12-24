'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { isVideo } from '@/lib/wall-video'
import { uploadWallVideo } from '@/components/portal/upload-wall-video'
import { WallCarousel } from '@/components/portal/wall-carousel'
import { WallPhotoPicker, appendWallPhotos, type WallSelection } from '@/components/portal/wall-photo-picker'
import { publishWallAlbum } from '@/app/actions/wall-album'
import { publishCampusPhoto, removeCampusPhoto } from '@/app/actions/campus-wall'

type Post = { author: string; canRemove: boolean; video: boolean; id: string; body: string; date: string; urls: (string | null)[] }

export function TeamWall({ posts, page }: { posts: Post[]; page: number }) {
  const router = useRouter()
  const composer = useRef<HTMLDetailsElement>(null)
  const lock = useRef(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [selection, setSelection] = useState<WallSelection>({ id: '', files: [] })
  const count = selection.files.length
  const video = count === 1 && isVideo(selection.files[0])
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
    setMessage(video ? 'Subiendo el vídeo…' : 'Preparando las fotos…')
    try {
      fields.set('source', 'campus')
      fields.set('authorized', 'yes')
      fields.set('body', [fields.get('title'), fields.get('description')].filter(Boolean).join('\n\n'))
      if (!video) {
        await appendWallPhotos(fields, selection)
        setMessage('Publicando en el Muro Academy…')
      }
      const result = video ? await uploadWallVideo(fields, selection, setProgress) : count > 1 ? await publishWallAlbum(fields) : await publishCampusPhoto(fields)
      if (result.error) { setMessage(result.error); return }
      setSelection({ id: '', files: [] })
      form.reset()
      if (composer.current) composer.current.open = false
      setAuthorized(false)
      setMessage(video ? 'Vídeo publicado.' : count > 1 ? `Carrusel publicado con ${count} fotos.` : 'Foto publicada.')
      if (page > 1) router.replace('/equipo/muro')
      else router.refresh()
    } catch {
      setMessage('No se pudo confirmar la publicación. Revisa los archivos y vuelve a intentarlo.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (lock.current || !confirm('¿Eliminar esta publicación del Muro Academy?')) return
    lock.current = true
    setBusy(true)
    try {
      const result = await removeCampusPhoto(id)
      setMessage(result.error || result.warning || 'Publicación eliminada del muro.')
      if (result.success && posts.length === 1 && page > 1) router.replace(`/equipo/muro?pagina=${page - 1}`)
      else router.refresh()
    } catch {
      setMessage('Comprueba la conexión y actualiza la página para ver si se ha retirado la publicación.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <>
    <details ref={composer} className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <summary className="cursor-pointer bg-gold px-5 py-4 font-bold text-navy">Publicar fotos o vídeo</summary>
      <form onSubmit={publish} className="p-5">
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <legend className="sr-only">Nueva publicación</legend>
        <p className="text-sm text-slate-600">Tu publicación será visible para todas las familias de Academy.</p>
        <label className="block font-semibold">Título
          <input required minLength={2} maxLength={120} name="title" defaultValue="Academy Costa Brava" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <label className="block font-semibold">Descripción (opcional)
          <textarea maxLength={1350} rows={2} name="description" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <WallPhotoPicker progress={progress} allowVideo files={selection.files} disabled={busy}
          onChange={next => { setSelection(next); setAuthorized(false); setMessage('') }} />
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" required checked={authorized}
          onChange={event => setAuthorized(event.target.checked)} className="mt-0.5 size-5 shrink-0" />
          He comprobado que todas las personas que aparecen tienen autorización para compartir su imagen y voz en el Muro Academy.</label>
        <button disabled={!count || !authorized || busy} className="w-full rounded-xl bg-gold p-3 font-bold text-navy disabled:opacity-50">
          {video ? 'Publicar vídeo' : count > 1 ? `Publicar carrusel de ${count} fotos` : 'Publicar foto'}
        </button>
      </fieldset>
      </form>
    </details>
    <p role="status" className="font-semibold text-navy empty:hidden">{progress == null ? message : ''}</p>
    {!posts.length && <p>Todavía no hay publicaciones en esta página.</p>}
    {posts.map(post => <article key={post.id} className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div>
          <p className="font-bold text-navy">{post.canRemove ? 'Tu publicación' : post.author}</p>
          <time className="text-sm text-slate-500" dateTime={post.date}>
            {new Date(post.date).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'long' })}
          </time>
        </div>
        {post.canRemove && <button type="button" disabled={busy} onClick={() => remove(post.id)}
          className="flex min-h-11 items-center gap-2 text-sm font-semibold text-red-700">
          <Trash2 size={16}/>Eliminar publicación
        </button>}
      </header>
      {post.urls.length > 1 ? <WallCarousel urls={post.urls}/> : post.urls[0] ?
        post.video ? <video controls playsInline preload="metadata" className="max-h-[62dvh] w-full bg-navy" src={post.urls[0]} />
          : <img loading="lazy" src={post.urls[0]} alt="Foto del Muro Academy" className="max-h-[62dvh] w-full bg-slate-50 object-contain" />
        : post.urls.length > 0 && <p className="px-4">Archivo no disponible.</p>}
      <p className="whitespace-pre-wrap break-words p-4 text-slate-800">{post.body}</p>
    </article>)}
  </>
}
