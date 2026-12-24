'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ImagePlus, X } from 'lucide-react'
import { useT } from '@/lib/i18n/client'
import { isVideo, videoExtension, maxWallVideoInputBytes } from '@/lib/wall-video'
import { maxWallPhotos } from '@/lib/wall-photos'

export type WallSelection = { id: string; files: File[] }

function Thumbnail({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    const element = image.current || video.current
    if (element) element.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return isVideo(file)
    ? <video ref={video} controls playsInline className="max-h-64 w-full rounded-xl bg-navy" />
    : <img ref={image} alt={file.name} className="aspect-square w-full rounded-xl object-cover" />
}

const fileKey = (file: File) => [file.name, file.size, file.lastModified].join(':')

export function WallPhotoPicker({ files, onChange, allowVideo = false, disabled = false, progress }: {
  files: File[]; onChange: (selection: WallSelection) => void; allowVideo?: boolean; disabled?: boolean; progress?: number | null
}) {
  const t = useT()
  const [error, setError] = useState('')
  function update(next: File[]) {
    setError('')
    if (next.length > maxWallPhotos) return setError(t('Puedes añadir hasta 10 fotos.'))
    if (next.some(isVideo) && (!allowVideo || next.length > 1)) return setError(t('Elige hasta 10 fotos o un solo vídeo.'))
    if (next.some(file => isVideo(file) && !videoExtension(file))) return setError(t('Selecciona un vídeo MP4, MOV o WebM.'))
    if (next.some(file => isVideo(file) && (!file.size || file.size > maxWallVideoInputBytes))) {
      return setError(t('Selecciona un vídeo MP4, MOV o WebM de hasta 300 MB.'))
    }
    if (next.some(file => !isVideo(file) && (!file.size || file.size > 20 * 1024 * 1024 ||
        !/^(image\/(jpeg|webp|png|heic|heif))$/.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)))) {
      return setError(t('Selecciona una imagen válida de hasta 20 MB.'))
    }
    onChange({ id: crypto.randomUUID(), files: next })
  }
  function move(index: number, target: number) {
    const next = [...files]
    next.splice(target, 0, ...next.splice(index, 1))
    update(next)
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    {!files.some(isVideo) && <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-400 bg-white p-3 text-sm font-bold text-navy focus-within:ring-2 focus-within:ring-gold">
      <ImagePlus className="size-5 text-gold" />
      {t(files.length ? 'Añadir más fotos' : allowVideo ? 'Añadir fotos o vídeo' : 'Seleccionar fotos')}
      <input type="file" multiple accept={allowVideo ? 'image/*,video/*' : 'image/jpeg,image/png,image/webp,image/heic,image/heif'} className="sr-only"
        onChange={event => {
          const selected = Array.from(event.target.files || [])
          event.target.value = ''
          if (selected.length) update([...new Map([...files, ...selected].map(file => [fileKey(file), file])).values()])
        }} />
    </label>}
    <p className="text-xs text-slate-600">{t(allowVideo ? 'Hasta 10 fotos o un vídeo de hasta 300 MB. Los vídeos de más de 20 MB se comprimen en tu dispositivo.' : 'Hasta 10 fotos por publicación.')}</p>
    {progress != null && <div role="status" className="space-y-1 text-sm font-semibold text-navy">
      <p>{t('Comprimiendo vídeo…')} {progress} %</p>
      <progress aria-label={t('Comprimiendo vídeo…')} value={progress} max={100} className="w-full accent-gold" />
      <p>{t('Mantén esta pantalla abierta hasta que termine la publicación.')}</p>
    </div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!!files.length && <ol className={files.length > 1 ? 'grid grid-cols-2 gap-3 sm:grid-cols-3' : 'mx-auto max-w-sm'}>
      {files.map((file, index) => <li key={fileKey(file)} className="min-w-0">
        <Thumbnail file={file} />
        <div className="flex items-center justify-between gap-0.5 text-sm font-bold text-navy">
          {files.length > 1 && <><span>{index + 1}</span>
            <button type="button" className="grid size-9 place-items-center disabled:opacity-20" disabled={!index} aria-label={`${t('Mover a la izquierda')} ${index + 1}`} onClick={() => move(index,index-1)}><ArrowLeft size={17}/></button>
            <button type="button" className="grid size-9 place-items-center disabled:opacity-20" disabled={index === files.length - 1} aria-label={`${t('Mover a la derecha')} ${index + 1}`} onClick={() => move(index,index+1)}><ArrowRight size={17}/></button></>}
          <button type="button" className="ml-auto grid size-10 place-items-center text-red-700" aria-label={`${t('Quitar adjunto')} ${index + 1}`} onClick={() => update(files.filter((_, n) => n !== index))}><X size={18}/></button>
        </div>
      </li>)}
    </ol>}
  </fieldset>
}

// Keep the full set in one request below the 4 MB Server Action limit.
export async function appendWallPhotos(form: FormData, selection: WallSelection) {
  form.set('id', selection.id)
  const budget = Math.floor(3 * 1024 * 1024 / selection.files.length)
  for (const file of selection.files) {
    if (file.size <= budget && ['image/jpeg','image/webp','image/png'].includes(file.type)) {
      form.append('photo', file)
      continue
    }
    const image = new Image()
    const url = URL.createObjectURL(file)
    try {
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      let scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
      let blob: Blob | null = null
      for (let attempt = 0; attempt < 6; attempt++) {
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
        blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.87))
        if (blob && blob.size <= budget) break
        scale *= 0.75
      }
      if (!blob || blob.size > budget) throw Error()
      form.append('photo', blob, 'foto.jpg')
    } catch {
      throw new Error('No se pudo leer una de las fotos. Revisa los archivos.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}
