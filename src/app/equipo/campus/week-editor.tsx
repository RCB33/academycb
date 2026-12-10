'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { changeCampusWeeks } from '@/app/actions/worker-campus'
import type { WorkerCampusRequest } from '@/lib/campus-worker'
import { offerCampusPrice } from '@/lib/offering'

const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })

export function CampusWeekEditor({ request }: { request: WorkerCampusRequest }) {
  const router = useRouter()
  const [weeks, setWeeks] = useState(request.weeks)
  const [size, setSize] = useState(request.size)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const program = request.program
  if (request.closed || !program) return null
  const fullPack = weeks.length === program.weeks.length
  const changed = [...weeks].sort().join() !== [...request.weeks].sort().join() || size !== request.size
  return <details className="rounded-xl border p-4">
    <summary className="cursor-pointer font-bold text-navy">Cambiar semanas o pack</summary>
    <form className="mt-4 space-y-3" onSubmit={async event => {
      event.preventDefault()
      if (busy || !changed || !weeks.length) return
      setBusy(true)
      setMessage('')
      try {
        const result = await changeCampusWeeks({ id: request.id, revision: request.acceptance.weekRevision, weeks, size })
        if (result.error) setMessage(result.error)
        else { setMessage('Semanas guardadas.'); router.refresh() }
      } catch { setMessage('No se pudo confirmar el cambio. Recarga la solicitud.') }
      finally { setBusy(false) }
    }}>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="font-semibold">Semanas de asistencia</legend>
        {program.weeks.map(week => <label key={week.id} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={weeks.includes(week.id)} onChange={event => {
            setWeeks(event.target.checked ? [...weeks, week.id] : weeks.filter(w => w !== week.id))
          }} />
          Semana {week.id} · {week.label} · {euro.format(week.price)}
        </label>)}
        <button type="button" className="rounded-lg border px-3 py-2 font-semibold" onClick={() => setWeeks(program.weeks.map(w => w.id))}>
          Elegir pack completo · {euro.format(program.pack_price)}
        </button>
        {fullPack && <label className="block text-sm font-bold">Talla de sudadera
          <input required maxLength={40} className="mt-1 block w-full rounded-lg border p-2" value={size} onChange={e => setSize(e.target.value)} />
        </label>}
        <p aria-live="polite" className="font-bold">Tarifa base: {euro.format(weeks.length ? offerCampusPrice(weeks, program) : 0)}</p>
        <button disabled={!changed || !weeks.length || (fullPack && !size.trim())} className="rounded-lg bg-navy px-4 py-3 font-bold text-white disabled:opacity-50">
          {busy ? 'Guardando…' : 'Guardar semanas'}
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>
}
