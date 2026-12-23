'use client'

import {useRef, useState} from 'react'
import {useRouter} from 'next/navigation'
import {useLocale} from '@/lib/i18n/client'
import {reportFamilyPayment} from '@/app/actions/payment-reports'
import {reportMethods} from '@/lib/payment-reports'
import type {FamilyReceipt} from '@/lib/family-payments-overview'
import {receiptBalance} from '@/lib/receipt-balance'

export function ReportPayment({receipt, today}: {receipt: FamilyReceipt; today:string}) {
    const router = useRouter()
    const locale = useLocale()
    const t = (es:string,ca:string,en:string) => ({es,ca,en})[locale]
    const lock = useRef(false)
    const [sending,setSending] = useState(false)
    const [sent,setSent] = useState(false)
    const [error,setError] = useState('')
    const status = receipt.report
    if (!status || !receipt.version || status.state==='pending') return null
    if (status.busy) return <p className="mt-2 text-sm font-medium">{t('Cobro vinculado a tarjeta. Si ya pagaste por otra vía, avisa a Secretaría antes de repetir el pago.','Cobrament vinculat a targeta. Si ja has pagat per una altra via, avisa Secretaria abans de repetir el pagament.','Card payment linked. If you already paid another way, contact the office before paying again.')}</p>
    const methods = {cash:t('Efectivo','Efectiu','Cash'),transfer:t('Transferencia','Transferència','Bank transfer'),bizum:'Bizum',wise:'Wise',external_card:t('Tarjeta externa / TPV','Targeta externa / TPV','External card terminal')}
    const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-normal'
    if (sent) return <p role="status">{t('Pago comunicado. No vuelvas a pagar.','Pagament comunicat. No tornis a pagar.','Reported. Do not pay again.')}</p>
    return <div className="mt-3 text-sm">
        {status.state==='rejected' && <p className="mb-2 break-words rounded-xl bg-rose-50 p-3 text-rose-900">{t('No se pudo validar el aviso anterior.','No s’ha pogut validar l’avís anterior.','The previous report could not be verified.')} {status.reason}</p>}
        <details className="rounded-xl border border-navy/20 bg-white">
            <summary className="min-h-11 cursor-pointer px-3 py-3 font-bold">{t('Ya he realizado el pago','Ja he fet el pagament','I already paid')}</summary>
            <form className="px-3 pb-4" onSubmit={async event=>{
                event.preventDefault()
                if(lock.current) return
                const data = new FormData(event.currentTarget)
                const proof = data.get('proof')
                if (proof instanceof File && proof.size>3*1024*1024) {setError(t('Máximo 3 MB.','Màxim 3 MB.','Maximum 3 MB.'));return}
                lock.current=true
                setSending(true)
                setError('')
                try {
                    const result=await reportFamilyPayment(data)
                    if(result.error) setError(result.error)
                    else {setSent(true); router.refresh()}
                } catch {setError(t('Actualiza Pagos para comprobar si llegó el aviso.','Actualitza Pagaments per comprovar si ha arribat l’avís.','Refresh Payments to check the report.'))}
                finally {lock.current=false;setSending(false)}
            }}>
                <input type="hidden" name="receipt" value={receipt.id}/>
                <input type="hidden" name="version" value={receipt.version}/>
                <fieldset disabled={sending} className="min-w-0 space-y-3 font-medium">
                    <p className="text-sm font-normal text-slate-600">{t('Solo para importes ya entregados. Secretaría lo comprobará. Este aviso no genera cargos ni cambia tus próximas cuotas.','Només per imports ja lliurats. Secretaria ho comprovarà. L’avís no genera càrrecs ni canvia les properes quotes.','For payments already made. The office will verify it. This report does not charge you or change future fees.')}</p>
                    <label className="block">{t('Cómo pagaste','Com vas pagar','Payment method')}
                        <select name="method" required defaultValue="" className={input}>
                            <option value="" disabled>{t('Elige el método','Tria el mètode','Choose method')}</option>
                            {reportMethods.map(m=><option key={m} value={m}>{methods[m]}</option>)}
                        </select>
                    </label>
                    <label className="block">{t('Importe pagado (€)','Import pagat (€)','Amount paid (€)')}
                        <input name="amount" required inputMode="decimal" defaultValue={receiptBalance(receipt).remaining.toFixed(2)} className={input}/>
                    </label>
                    <label className="block">{t('Fecha de pago','Data del pagament','Payment date')}
                        <input type="date" name="date" required max={today} defaultValue={today} className={input}/>
                    </label>
                    <label className="block">{t('Justificante opcional','Justificant opcional','Optional proof')} · PDF, JPG, PNG (3 MB)
                        <input type="file" name="proof" accept="image/jpeg,image/png,application/pdf" className="mt-2 block w-full min-w-0 text-xs"/>
                    </label>
                    <label className="block">{t('Observaciones opcionales','Observacions opcionals','Optional notes')}
                        <textarea rows={2} name="note" maxLength={500} className={input}/>
                    </label>
                    <button className="min-h-11 w-full rounded-xl bg-navy p-3 font-bold text-white disabled:opacity-50">{sending?'…':t('Comunicar pago','Comunica el pagament','Report payment')}</button>
                </fieldset>
                {error && <p role="alert" className="mt-2 text-rose-800">{error}</p>}
            </form>
        </details>
    </div>
}
