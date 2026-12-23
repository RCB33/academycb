export const reportMethods = ['cash','transfer','bizum','wise','external_card'] as const
export type ReportMethod = typeof reportMethods[number]
export const methodNames: Record<ReportMethod, string> = {
    cash: 'Efectivo', transfer: 'Transferencia', bizum: 'Bizum', wise: 'Wise', external_card: 'Tarjeta externa / TPV',
}
export type FamilyReportStatus = {
    payment_id: string
    state: 'pending' | 'approved' | 'rejected' | null
    amount: number | null
    method: ReportMethod | null
    paid_date: string | null
    reason: string | null
    busy: boolean
}
export function parseReportAmount(input: FormDataEntryValue | null) {
    if (typeof input !== 'string' || !/^\d{1,7}([.,]\d{1,2})?$/.test(input.trim())) return 0
    return Number(input.trim().replace(',', '.'))
}
