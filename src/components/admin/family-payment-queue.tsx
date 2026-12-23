'use client'

import {useEffect, useRef, useState} from 'react'
import {CheckCircle2, FileText, RefreshCw} from 'lucide-react'
import {familyReportProof, listFamilyReports, reviewFamilyPayment} from '@/app/actions/payment-reports'
import {methodNames, parseReportAmount, reportMethods} from '@/lib/payment-reports'

const euro = (n:number) => new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n)
const when = (v:string) => new Date(v).toLocaleString('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'})
const day = (v:string) => v.split('-').reverse().join('/')
type Page = Awaited<ReturnType<typeof listFamilyReports>>
type Report = Page['items'][number]
const input = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-base font-normal'

function Review({item,done}:{item:Report;done:(message:string)=>void}) {
    const [error,setError]=useState('')
    const [busy,setBusy]=useState(false)
    const lock=useRef(false)
    const pending=item.state==='pending'
    return <article className="min-w-0 space-y-3 rounded-xl border bg-white p-4 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
            <div className="min-w-0 break-words"><h3 className="text-base font-black">{item.name}</h3>
                <p>{item.title} {item.month && ' · '+item.month}</p>
            </div>
            <strong className="text-lg">{euro(item.amount)} · {methodNames[item.method]}</strong>
        </div>
        <p>Comunicado por <strong>{item.reporter}</strong> · {when(item.at)} · Pago del {day(item.date)}</p>
        {item.note && <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3">{item.note}</p>}
        {item.hasProof && <button type="button" className="flex min-h-11 items-center gap-2 font-semibold underline" onClick={async()=>{
            try {window.location.assign(await familyReportProof(item.id))}
            catch {setError('No se pudo descargar el justificante. Vuelve a intentarlo.')}
        }}><FileText size={16}/>Descargar justificante</button>}
        {pending ? <details>
            <summary className="cursor-pointer rounded-lg bg-navy p-3 text-center font-bold text-white">Revisar · Saldo {euro(item.remaining)}</summary>
            {item.changed && <p className="mt-3 text-rose-800">El recibo ha cambiado. Comprueba los abonos antes de descartar el aviso.</p>}
            <form className="mt-3" onSubmit={async e=>{
                e.preventDefault()
                if(lock.current) return
                const data=new FormData(e.currentTarget)
                const button=(e.nativeEvent as SubmitEvent).submitter
                if (!(button instanceof HTMLButtonElement)) return
                const approve=button.value==='approve'
                data.set('decision',button.value)
                const amount=parseReportAmount(data.get('amount'))
                if (approve && (!amount || amount>item.remaining)) {setError('El importe debe ser positivo y no superar el saldo pendiente.');return}
                const message=approve ? `¿Has comprobado que se recibieron ${euro(amount)} para ${item.name}? Se registrará un abono en este recibo sin cargar ninguna tarjeta.`
                    : '¿Rechazar el aviso sin registrar un cobro? La familia podrá ver el motivo.'
                if (!window.confirm(message)) return
                lock.current=true
                setBusy(true)
                setError('')
                try {
                    const result=await reviewFamilyPayment(data)
                    if(result.error) setError(result.error)
                    else done(approve?'Abono registrado. Saldo actualizado.':'Aviso rechazado. No se ha registrado ningún ingreso.')
                } catch {setError('Actualiza la lista y revisa el historial antes de volver a intentarlo.')}
                finally {lock.current=false;setBusy(false)}
            }}>
                <input type="hidden" name="id" value={item.id}/>
                <fieldset disabled={busy} className="min-w-0 space-y-3 font-semibold">
                    <p className="text-sm font-normal">Comprueba la caja o el movimiento bancario. Si ya está registrado, rechaza el aviso. Wise se contabiliza como transferencia.</p>
                    <div className="grid gap-3 md:grid-cols-3">
                        <label>Importe recibido (€)<input className={input} name="amount" inputMode="decimal" defaultValue={item.amount.toFixed(2)} required/></label>
                        <label>Fecha de cobro<input className={input} name="date" type="date" defaultValue={item.date} required/></label>
                        <label>Método<select className={input} name="method" defaultValue={item.method}>
                            {reportMethods.map(m=><option key={m} value={m}>{methodNames[m]}</option>)}
                        </select></label>
                    </div>
                    <label className="block">Motivo si corriges o rechazas el aviso
                        <textarea className={input} name="note" maxLength={500} rows={2} placeholder="Si lo rechazas, el tutor verá este motivo."/>
                    </label>
                    <div className="flex flex-wrap gap-3">
                        <button type="submit" value="approve" disabled={item.changed} className="min-h-11 rounded-xl bg-emerald-800 px-4 font-bold text-white disabled:opacity-40">Confirmar cobro recibido</button>
                        <button type="submit" formNoValidate value="reject" className="min-h-11 rounded-xl border border-rose-300 px-4 text-rose-800">Rechazar aviso</button>
                    </div>
                </fieldset>
            </form>
        </details> : <div className="space-y-1">
            <p className="font-bold">{item.state==='approved'?'Confirmado':'Rechazado'} por {item.reviewer} · {when(item.reviewed)}</p>
            {item.state==='approved' && <p>{euro(item.verifiedAmount)} · {methodNames[item.verifiedMethod]} · {day(item.verifiedDate)} {item.voided && ' · Abono anulado posteriormente'}</p>}
            {item.reason && <p className="break-words">{item.reason}</p>}
        </div>}
        {error && <p role="alert" className="font-semibold text-rose-800">{error}</p>}
    </article>
}

export function FamilyPaymentQueue({onSaved}:{onSaved:()=>Promise<void>}) {
    const [history,setHistory]=useState(false)
    const [page,setPage]=useState(0)
    const [reload,setReload]=useState(0)
    const [result,setResult]=useState<Page|null>(null)
    const [count,setCount]=useState<number|null>(null)
    const [error,setError]=useState(false)
    const [message,setMessage]=useState('')
    useEffect(()=>{
        let live=true
        listFamilyReports(history,page).then(data=>{
            if(!live) return
            if(!history) setCount(data.count)
            if(page && !data.items.length) {setPage(page-1);return}
            setResult(data)
        }).catch(()=>{if(live)setError(true)})
        return ()=>{live=false}
    },[page,history,reload])
    function load(nextHistory:boolean, nextPage=0) {
        setError(false);setResult(null);setHistory(nextHistory);setPage(nextPage);setReload(n=>n+1)
    }
    return <details className="rounded-2xl border border-slate-200 bg-white p-4 text-navy shadow-sm">
        <summary className="min-h-11 cursor-pointer py-2 font-black">
            Pagos por verificar <span className="ml-1 rounded-full bg-amber-100 px-3 py-1 text-amber-900">{count??(error?'!':'…')}</span>
        </summary>
        <div className="space-y-3">
            <p className="text-sm text-slate-600">Avisos de familias de todos los meses. Solo se contabilizan al confirmar el cobro.</p>
            <div className="flex flex-wrap gap-2 text-sm font-bold">
                {['Pendientes','Historial'].map((title,i)=><button type="button" key={title} aria-pressed={history===Boolean(i)} onClick={()=>load(Boolean(i))}
                    className="min-h-11 rounded-xl border px-3 aria-pressed:bg-gold">{title}</button>)}
                <button type="button" className="inline-flex min-h-11 items-center gap-1 px-2" onClick={()=>load(history,page)}><RefreshCw size={15}/>Actualizar</button>
            </div>
            {message && <p role="status" className="font-semibold">{message}</p>}
            {error ? <p role="alert">No se han podido consultar los avisos. Pulsa Actualizar.</p>
                : !result ? <p>Cargando…</p> : !result.items.length ? <p className="flex items-center gap-2"><CheckCircle2 size={18}/>{history?'Sin revisiones.':'No quedan avisos por verificar.'}</p>
                : result.items.map(item=><Review key={item.id} item={item} done={text=>{setMessage(text);load(false,page);void onSaved()}}/>)}
            {result && result.count>20 && <div className="flex justify-between">
                <button disabled={!page} onClick={()=>load(history,page-1)}>Anterior</button>
                <span>{page+1} / {Math.ceil(result.count/20)}</span>
                <button disabled={(page+1)*20>=result.count} onClick={()=>load(history,page+1)}>Siguiente</button>
            </div>}
        </div>
    </details>
}
