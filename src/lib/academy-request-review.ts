import { z } from 'zod'
import { academyQuote, calendarDate, type AcademyPlan, type AcademyGroup } from '@/lib/offering'

export const academyRequestReviewSchema = z.object({
  startDate: calendarDate,
  chargeEnrollment: z.boolean(),
  chargePlus: z.boolean().default(true),
  revision: z.string().regex(/^[a-f0-9]{32}$/),
})
export type AcademyRequestReviewInput = z.infer<typeof academyRequestReviewSchema>
export type AcademyRequestReviewContext = {
  revision: string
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
      family_batch_id?: string
      admin_completion?: { charge_enrollment: boolean }
    }
  }
}

export function reviewedAcademyQuote(context: AcademyRequestReviewContext, startDate: string, chargeEnrollment: boolean, chargePlus = true) {
  const d = context.request.academy_details
  return academyQuote({ ...d.plan, enrollment_fee: chargeEnrollment && !context.fee_exempt ? d.plan.enrollment_fee : 0 }, startDate, chargePlus && !context.plus_recorded && d.quote.plus === 50)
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
