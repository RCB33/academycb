'use client'

import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useT } from '@/lib/i18n/client'

export function WallCarousel({ urls }: { urls: (string | null)[] }) {
  const t = useT()
  const track = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(0)
  const move = (index: number) => {
    const element = track.current
    if (!element || index < 0 || index >= urls.length) return
    element.scrollTo({ left: index * element.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  const arrow = 'absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-navy/70 text-white shadow ring-1 ring-white/40 hover:bg-navy focus-visible:outline-gold'
  return <section aria-label={t('Carrusel de fotos')} className="relative min-w-0 overflow-hidden bg-navy">
    <div ref={track} tabIndex={0} className="scrollbar-hide flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain focus-visible:outline-gold"
      onScroll={event => {
        const { scrollLeft, clientWidth } = event.currentTarget
        if (clientWidth) setCurrent(Math.max(0, Math.min(urls.length - 1, Math.round(scrollLeft / clientWidth))))
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault()
          move(current + (event.key === 'ArrowRight' ? 1 : -1))
        }
      }}>
      {urls.map((url, index) => <div key={index} className="flex aspect-square max-h-[62dvh] w-full flex-none snap-center snap-always items-center justify-center">
        {url ? <img src={url} draggable={false} loading={index > 1 ? 'lazy' : 'eager'} className="h-full w-full object-contain"
          alt={`${t('Foto')} ${index + 1} / ${urls.length}`} /> : <p className="text-sm text-white">{t('Foto no disponible')}</p>}
      </div>)}
    </div>
    <span aria-live="polite" className="pointer-events-none absolute right-3 top-3 rounded-full bg-navy/80 px-3 py-1 text-xs font-bold tabular-nums text-white">{current + 1} / {urls.length}</span>
    {current > 0 && <button type="button" className={`${arrow} left-2`} aria-label={t('Foto anterior')} onClick={() => move(current - 1)}><ChevronLeft /></button>}
    {current < urls.length - 1 && <button type="button" className={`${arrow} right-2`} aria-label={t('Foto siguiente')} onClick={() => move(current + 1)}><ChevronRight /></button>}
    <div className="flex justify-center bg-white py-1">
      {urls.map((_, index) => <button key={index} type="button" onClick={() => move(index)} aria-current={index === current ? 'true' : undefined}
        aria-label={`${t('Ver foto')} ${index + 1}`} className="grid size-6 place-items-center">
        <span className={`rounded-full ${index === current ? 'size-2.5 bg-gold' : 'size-2 bg-slate-300'}`} />
      </button>)}
    </div>
  </section>
}
