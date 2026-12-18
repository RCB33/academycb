import { operationalLog } from '@/lib/operational-log'
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { registrationEmailDetails } from '@/lib/registration-email-details'
import { familyWhatsAppGroups } from '@/lib/family-whatsapp-groups'
import { escapeHtml, renderCommunicationEmail } from '@/lib/communication-email'
import { registrationEmailContent } from '@/lib/registration-email-content'

// Internal helper, never a public server action. Failure cannot undo a saved request.
export async function deliverRegistrationEmails(source: 'enrollment' | 'event' | 'membership', sourceId: string) {
  try {
    const db = createAdminClient()
    const { data, error } = await db.from('registration_email_outbox').select('id').eq('source_type', source).eq('source_id', sourceId).neq('status', 'sent').order('created_at').limit(10)
    if (error) throw error
    for (const row of data || []) await deliverRegistrationEmail(row.id)
  } catch { operationalLog('email.queue_failed',{source:'email'}) }
}

export async function deliverRegistrationEmail(id: string) {
  try {
    const db = createAdminClient()
    const { data, error } = await db.rpc('claim_registration_email', { message_id: id })
    if (error) throw error
    const row = data?.[0]
    if (!row) return
    let failure = 'provider_unavailable'
    try {
      if (!process.env.RESEND_API_KEY) { failure = 'missing_api_key'; throw new Error(failure) }
      const details=await registrationEmailDetails(row.source_type,row.source_id,row.event_kind,row.recipient)
      const groups = details?.welcome ? familyWhatsAppGroups : []
      const heading = 'Grupos de WhatsApp'
      const invitation = 'Si quieres recibir los avisos de tu actividad, puedes unirte a su grupo. También encontrarás estas invitaciones en el Portal Familias.'
      const groupsText = groups.length ? ['', '', heading, invitation, ...groups.map(g => g.label + ': ' + g.href)].join('\n') : ''
      const groupsHtml = groups.length ? `<h2 style="margin:24px 0 8px;color:#10294a;font-size:19px">${heading}</h2><p>${invitation}</p>${groups.map(g =>
        `<p><a style="color:#10294a;font-weight:bold" href="${escapeHtml(g.href)}">${escapeHtml(g.label)}</a></p>`
      ).join('')}` : ''
      const access = details?.familyAccess ? {email:row.recipient,status:details.familyAccess} : undefined
      const content = details ? {
        subject: details.subject,
        text: details.message + (access && access.status !== 'pending' ? `\n\nTu email de acceso: ${row.recipient}` : '') + groupsText,
        html: renderCommunicationEmail(details.subject,details.message,details.action,access,details.welcome,groupsHtml),
      } : registrationEmailContent(row.source_type,row.event_kind)
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `registration-${row.id}` },
        body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL || 'Academy Costa Brava <info@academycostabrava.com>', to: [row.recipient], reply_to: 'costabravaacademy@gmail.com', ...content }),
      })
      if (!response.ok) { failure = `provider_http_${response.status}`; throw new Error(failure) }
      const result = await response.json()
      if (typeof result.id !== 'string') throw new Error('invalid_provider_response')
      const saved = await db.from('registration_email_outbox').update({ status: 'sent', provider_id: result.id, sent_at: new Date().toISOString(), last_error: null }).eq('id', id).eq('status', 'sending')
      if (saved.error) throw saved.error
      return
    } catch {
      operationalLog('email.delivery_failed',{source:'email'})
      await db.from('registration_email_outbox').update({ status: 'failed', last_error: failure }).eq('id', id).eq('status', 'sending')
    }
  } catch { operationalLog('email.delivery_failed',{source:'email'}) }
}
