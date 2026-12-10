'use client'

import { useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { continueStoreCheckout } from '@/app/actions/store-payment'

export function StorePayButton({token,test}:{token:string;test:boolean}) {
  const t=useT(),[busy,setBusy]=useState(false),[error,setError]=useState('')
  return <div><button disabled={busy} className="w-full rounded-xl bg-gold p-4 font-bold text-navy disabled:opacity-60" onClick={async()=>{
    setBusy(true);setError('')
    try {
      const result=await continueStoreCheckout(token)
      if(result.url){window.location.assign(result.url);return}
      setError(result.error||'No se pudo abrir el pago.')
    } catch {setError('No se pudo abrir el pago.')}
    setBusy(false)
  }}>{t(busy?'Abriendo Stripe…':test?'Probar pago con tarjeta':'Pagar con tarjeta')}</button>
  {error&&<p role="alert" className="mt-2 text-sm">{t(error)}</p>}</div>
}
