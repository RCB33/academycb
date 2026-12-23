'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireFinanceAccess, requireRole } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { receiptBalance } from '@/lib/receipt-balance'
import { parseReportAmount, reportMethods } from '@/lib/payment-reports'

const bucket = 'family-payment-reports'
const fields = z.object({
    amount: z.number().positive().max(1000000),
    method: z.enum(reportMethods),
    date: z.string().date(),
    note: z.string().trim().max(500),
})
function details(form: FormData) {
    return fields.safeParse({amount: parseReportAmount(form.get('amount')), method: form.get('method'),
        date: form.get('date'), note: form.get('note') || ''})
}
function refresh() {
    for (const path of ['/admin/finanzas','/portal/pagos','/portal/dashboard','/admin/crm/alumnos']) revalidatePath(path)
    revalidatePath('/admin/crm/alumnos/[childId]', 'page')
}

export async function reportFamilyPayment(form: FormData) {
    const {supabase,user} = await requireRole(['guardian'])
    const receipt = z.string().uuid().parse(form.get('receipt'))
    const version = z.string().datetime({offset:true}).parse(form.get('version'))
    const parsed = details(form)
    if (!parsed.success) return {error:'Revisa importe, fecha y método.'}
    const {amount,date,method,note} = parsed.data
    const file = form.get('proof')
    let path: string | null = null
    if (file instanceof File && file.size) {
        if (file.size > 3*1024*1024) return {error:'El justificante supera los 3 MB.'}
        // Verify eligibility with the guardian session before the privileged, private upload.
        const {data:eligible,error} = await supabase.rpc('family_report_status')
        if (error || !eligible?.some((p:{payment_id:string; busy:boolean; state:string}) =>
            p.payment_id===receipt && !p.busy && p.state!=='pending')) return {error:'Recibo no disponible. Actualiza Pagos.'}
        const bytes = Buffer.from(await file.arrayBuffer())
        const ext = bytes.subarray(0,5).toString()==='%PDF-' ? 'pdf'
            : bytes[0]===255 && bytes[1]===216 && bytes[2]===255 ? 'jpg'
            : bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a' ? 'png' : null
        if (!ext) return {error:'Usa un PDF, JPG o PNG válido.'}
        path = `${user.id}/${crypto.randomUUID()}.${ext}`
        const uploaded = await createAdminClient().storage.from(bucket).upload(path, bytes, {
            contentType:ext==='pdf'?'application/pdf':ext==='jpg'?'image/jpeg':'image/png', upsert:false,
        })
        if (uploaded.error) return {error:'No se pudo guardar el justificante. Vuelve a intentarlo.'}
    }
    const {error} = await supabase.rpc('submit_family_payment_report',{
        receipt,version_input:version,amount_input:amount,method_input:method,date_input:date,note_input:note,proof_input:path,
    })
    if (error) {
        if (path && error.code) await createAdminClient().storage.from(bucket).remove([path])
        return {error:error.code==='P0001'?error.message:'No se pudo confirmar el aviso. Actualiza Pagos antes de repetirlo.'}
    }
    refresh()
    return {success:true}
}

export async function reviewFamilyPayment(form: FormData) {
    const {supabase} = await requireFinanceAccess()
    const id = z.string().uuid().parse(form.get('id'))
    const approve = z.enum(['approve','reject']).parse(form.get('decision'))==='approve'
    const parsed = details(form)
    const reason = String(form.get('note')||'').trim()
    if (approve && !parsed.success) return {error:'Revisa el importe, la fecha y el método recibido.'}
    if ((!approve && reason.length<3) || reason.length>500) return {error:'Escribe un motivo de 3 a 500 caracteres.'}
    const {error} = await supabase.rpc('review_family_payment_report',{
        report_input:id,approve,amount_input:approve?parsed.data?.amount:null,method_input:approve?parsed.data?.method:null,
        date_input:approve?parsed.data?.date:null,reason_input:reason,
    })
    if (error) return {error:error.code==='P0001'?error.message:'No se pudo verificar el aviso. Actualiza la lista antes de repetirlo.'}
    refresh()
    return {success:true}
}

export async function listFamilyReports(history = false, page = 0) {
    const {supabase} = await requireFinanceAccess()
    const start = z.number().int().min(0).max(100000).parse(page)*20
    const query = supabase.from('family_payment_reports').select(
        'id,payment_id,payment_version,reported_at,reporter_id,reviewer_id,amount,method,paid_date,note,state,reviewed_at,reason,verified_method,verified_amount,verified_date,proof_path,child:children(full_name),receipt:payments(description,covered_month,amount,updated_at,status,manual_receipt_allocations(amount,voided_at,paid_date,method)),batch:manual_collection_batches(voided_at)',
        {count:'exact'})
    const {data,count,error} = await (history?query.neq('state','pending'):query.eq('state','pending'))
        .order(history?'reviewed_at':'reported_at',{ascending:!history}).order('id').range(start,start+19)
    if (error) throw Error('No se pudieron cargar los avisos.')
    const ids = [...new Set((data||[]).flatMap(r=>[r.reporter_id,r.reviewer_id]).filter(Boolean))]
    // Finance users may not browse Auth. Return only display names for this page.
    const admin = createAdminClient()
    const [profiles,guardians] = ids.length ? await Promise.all([
        admin.from('profiles').select('id,full_name').in('id',ids),
        admin.from('guardians').select('user_id,full_name').in('user_id',ids),
    ]) : [{data:[],error:null},{data:[],error:null}]
    if (profiles.error || guardians.error) throw Error('No se pudo identificar a los participantes.')
    const one = <T,>(entry:T|T[]|null) => Array.isArray(entry)?entry[0]:entry
    const items = (data||[]).map(r=>{
        const receipt = one(r.receipt)
        const reporter = guardians.data?.find(g=>g.user_id===r.reporter_id)?.full_name || profiles.data?.find(p=>p.id===r.reporter_id)?.full_name
        return {id:r.id as string, name:one(r.child)?.full_name || 'Jugador', title:receipt?.description||'Recibo',
            month:receipt?.covered_month, reporter:reporter||'Tutor', reviewer:profiles.data?.find(p=>p.id===r.reviewer_id)?.full_name || 'Administración',
            at:r.reported_at, reviewed:r.reviewed_at, state:r.state, amount:Number(r.amount), method:r.method as typeof reportMethods[number],
            date:r.paid_date, note:r.note, reason:r.reason, verifiedMethod:r.verified_method as typeof reportMethods[number],
            verifiedAmount:Number(r.verified_amount),verifiedDate:r.verified_date, hasProof:Boolean(r.proof_path),
            remaining:receipt?receiptBalance(receipt).remaining:0,
            changed:!receipt || receipt.updated_at!==r.payment_version || !['pending','failed'].includes(receipt.status),
            voided:Boolean(one(r.batch)?.voided_at)}
    })
    return {items,count:count||0}
}

export async function familyReportProof(id: string) {
    const {supabase} = await requireFinanceAccess()
    const {data:r,error} = await supabase.from('family_payment_reports').select('proof_path').eq('id',z.string().uuid().parse(id)).single()
    if (error || !r?.proof_path) throw Error('Justificante no disponible.')
    const {data} = await createAdminClient().storage.from(bucket).createSignedUrl(r.proof_path,90,{download:true})
    if (!data) throw Error('No se pudo recuperar el justificante.')
    return data.signedUrl
}
