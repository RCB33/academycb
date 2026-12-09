'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { correctCampusRequestPhone } from '@/app/actions/worker-campus'

export function CampusRequestPhoneReview({ id, phone }: { id: string; phone: string | null }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  return <details className="my-4 rounded-xl border border-slate-300 bg-white p-4">
    <summary className="cursor-pointer font-bold text-navy">Revisar teléfono del tutor</summary>
    <p className="mt-3 text-sm">Teléfono de la solicitud: {phone || 'Sin teléfono'}. Confirma el número con la familia antes de corregirlo.</p>
    <form className="mt-3 space-y-3" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const form = event.currentTarget
      const data = new FormData(form)
      setBusy(true)
      setMessage('')
      try {
        const result = await correctCampusRequestPhone({ id, expectedPhone: phone, confirmedPhone: data.get('phone'), verified: data.get('verified') === 'on' })
        if (result.error) { setMessage(result.error); return }
        form.reset()
        setMessage('Teléfono comprobado. Ya puedes volver a aceptar la plaza.')
        router.refresh()
      } catch {
        setMessage('No se pudo completar la revisión. Recarga para comprobar el estado.')
      } finally { setBusy(false) }
    }}>
      <fieldset className="space-y-3" disabled={busy}>
        <label className="block text-sm font-bold">Teléfono confirmado por la familia
          <input type="tel" name="phone" required autoComplete="off" maxLength={20} className="mt-1 w-full rounded-lg border p-3" />
        </label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="verified" required />He comprobado este número con la familia.</label>
        <button className="rounded-lg bg-navy px-4 py-3 text-sm font-bold text-white" type="submit">{busy ? 'Comprobando…' : 'Guardar teléfono en la solicitud'}</button>
      </fieldset>
      {message && <p role="status" className="rounded-lg bg-slate-100 p-3 text-sm">{message}</p>}
    </form>
  </details>
}
