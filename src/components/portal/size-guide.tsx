'use client'

import { useState } from 'react'
import { Ruler, ExternalLink, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useT } from '@/lib/i18n/client'
import { validSizeGuideUrl } from '@/lib/size-guide'

export function SizeGuide({ url, productName }: { url?: string | null; productName: string }) {
  const t = useT()
  const [zoom, setZoom] = useState(false), [failed, setFailed] = useState(false)
  if (!url || !validSizeGuideUrl(url)) return null
  const pdf = url.endsWith('.pdf')
  return <Dialog onOpenChange={() => { setZoom(false); setFailed(false) }}>
    <DialogTrigger asChild><Button type="button" variant="outline" className="min-h-11 w-full border-gold/40 text-navy"><Ruler className="mr-2 h-4 w-4" />{t('Ver guía de tallas')}</Button></DialogTrigger>
    <DialogContent className="max-w-3xl rounded-2xl p-4 sm:p-6">
      <DialogHeader className="pr-6"><DialogTitle>{t('Guía de tallas')}</DialogTitle><DialogDescription>{productName} · {t('Consulta las medidas antes de elegir tu talla.')}</DialogDescription></DialogHeader>
      <div className="flex flex-wrap gap-2">
        {!pdf && <Button type="button" variant="outline" className="min-h-11" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOut className="mr-2 h-4 w-4" /> : <ZoomIn className="mr-2 h-4 w-4" />}{t(zoom ? 'Ajustar imagen' : 'Ampliar imagen')}</Button>}
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium text-navy"><ExternalLink className="h-4 w-4" />{t(pdf ? 'Abrir o descargar PDF' : 'Abrir imagen original')}</a>
      </div>
      {pdf ? <><p className="text-sm text-slate-600">{t('Si no aparece el documento, pulsa «Abrir o descargar PDF».')}</p><iframe title={`${t('Guía de tallas')} · ${productName}`} src={url} className="h-[55dvh] w-full rounded-lg border" /></> : <div className="max-h-[60dvh] overflow-auto rounded-lg border bg-white">
        {failed && <p role="status" className="p-4 text-sm">{t('No se pudo cargar la imagen. Puedes abrir el archivo original.')}</p>}
        {/* Uploaded catalogue assets are displayed at their original resolution for legible measurements. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`${t('Guía de tallas')} · ${productName}`} onError={() => setFailed(true)} style={{ width: zoom ? '200%' : '100%', maxWidth: 'none' }} className="h-auto" />
      </div>}
    </DialogContent>
  </Dialog>
}
