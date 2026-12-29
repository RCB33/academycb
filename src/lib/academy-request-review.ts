import { z } from 'zod'
import { academyQuote, calendarDate, type AcademyPlan, type AcademyGroup, type AcademyEquipmentSelection } from '@/lib/offering'

export const academyRequestReviewSchema = z.object({
  startDate: calendarDate,
  chargeEnrollment: z.boolean(),
  chargePlus: z.boolean().default(true),
  paymentReview: z.object({
    monthly_price: z.number().positive().max(10000).refine(n => Number.isInteger(Math.round(n * 1000000) / 10000), 'Usa como máximo dos decimales'),
    payment_choice: z.enum(['cash', 'monthly_card']),
    price_reason: z.string().max(500),
    paid_months: z.array(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), paid_date: calendarDate })).max(12),
    history_reviewed: z.boolean(),
    equipment_reviewed: z.boolean().optional(),
    january_2027_full_fee: z.boolean().optional(),
  }).optional(),
  revision: z.string().regex(/^[a-f0-9]{32}$/),
})
export type AcademyRequestReviewInput = z.infer<typeof academyRequestReviewSchema>
// A draft is not an approval, payment, or amended offer; only structured fields are saved.
export const academyReviewDraftSchema = z.object({
  startDate: calendarDate,
  chargeEnrollment: z.boolean(),
  chargePlus: z.boolean(),
  monthlyPrice: z.number().positive().max(10000).refine(n=>Math.abs(n*100-Math.round(n*100))<0.000001),
  paymentChoice: z.enum(['cash','monthly_card']),
  priceReason: z.string().max(500),
  paidMonths: z.array(z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),paid_date:z.union([calendarDate,z.literal('')])})).max(12),
})
export type AcademyReviewDraft = z.infer<typeof academyReviewDraftSchema>
export type AcademyRequestReviewContext = {
  revision: string
  review_draft?: {input: AcademyReviewDraft; saved_at:string}
  child_id: string | null
  fee_exempt: boolean
  plus_recorded: boolean
  identity?: {
    guardian_id: string | null
    child_id: string | null
    match: 'existing_player' | 'existing_guardian' | 'new_family'
  }
  request: {
    id: string; child_name: string; guardian_name: string; email: string; phone: string
    status: string; notes: string | null; created_at: string
    academy_details: {
      plan: AcademyPlan; groups: AcademyGroup[]; start_date: string; payment_choice: string
      quote: ReturnType<typeof academyQuote>
      equipment?: AcademyEquipmentSelection
      family_batch_id?: string
      admin_completion?: { charge_enrollment: boolean }
    }
  }
}

export function reviewedAcademyQuote(context: AcademyRequestReviewContext, startDate: string, chargeEnrollment: boolean, chargePlus = true, monthlyPrice?: number) {
  const d = context.request.academy_details
  if (monthlyPrice !== undefined && (!Number.isFinite(monthlyPrice) || monthlyPrice <= 0 || monthlyPrice > 10000 || Math.abs(monthlyPrice * 100 - Math.round(monthlyPrice * 100)) > 0.000001)) throw Error('Cuota mensual no válida')
  return academyQuote({ ...d.plan, price: monthlyPrice ?? d.plan.price, enrollment_fee: chargeEnrollment && !context.fee_exempt ? d.plan.enrollment_fee : 0 }, startDate, chargePlus && !context.plus_recorded && d.quote.plus === 50, d.equipment?.price ?? 0)
}


/** Retain the administrator's edits, but respect the refreshed season and fee exemption. */
export function retainedAcademyReviewInput(context: AcademyRequestReviewContext, startDate: string, chargeEnrollment: boolean, chargePlus = true) {
  const d = context.request.academy_details
  const validDate = calendarDate.safeParse(startDate).success && startDate >= d.plan.season_start && startDate <= d.plan.season_end
  return {
    startDate: validDate ? startDate : d.start_date,
    chargeEnrollment: chargeEnrollment && !context.fee_exempt && d.plan.enrollment_fee > 0,
    chargePlus: chargePlus && !context.plus_recorded && d.quote.plus === 50,
  }
}

export function reviewedPaymentSchedule(quote: ReturnType<typeof academyQuote>, startDate: string, paidMonths: {month:string;paid_date:string}[], today: string) {
  const months = [{month:startDate.slice(0,7),amount:quote.first_month,due_date:startDate},...quote.remaining]
  const cutoff = startDate.slice(0,7) > today.slice(0,7) ? startDate.slice(0,7) : today.slice(0,7)
  const paid = new Set(paidMonths.map(p=>p.month))
  const pending = months.filter(m=>!paid.has(m.month))
  return {months, paidTotal:months.filter(m=>paid.has(m.month)).reduce((n,m)=>n+m.amount,0),
    dueNow:Math.round((pending.filter(m=>m.month<=cutoff).reduce((n,m)=>n+m.amount,0)+quote.enrollment_fee+quote.plus+(quote.equipment??0))*100)/100,
    future:pending.filter(m=>m.month>cutoff)}
}

export function academyReviewInitial(context: AcademyRequestReviewContext): AcademyReviewDraft {
  const d=context.request.academy_details
  const parsed=academyReviewDraftSchema.safeParse(context.review_draft?.input)
  const draft=parsed.success?parsed.data:null
  const startDate=draft && draft.startDate>=d.plan.season_start && draft.startDate<=d.plan.season_end?draft.startDate:d.start_date
  return {startDate,chargeEnrollment:!context.fee_exempt && d.plan.enrollment_fee>0 && (draft?.chargeEnrollment??d.admin_completion?.charge_enrollment??true),chargePlus:!context.plus_recorded && d.quote.plus===50 && (draft?.chargePlus??true),monthlyPrice:draft?.monthlyPrice??d.plan.price,paymentChoice:draft?.paymentChoice??(d.payment_choice==='cash'?'cash':'monthly_card'),priceReason:draft?.priceReason??'',paidMonths:draft?.paidMonths??[]}
}
