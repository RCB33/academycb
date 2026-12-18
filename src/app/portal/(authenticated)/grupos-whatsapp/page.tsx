import { ArrowUpRight, MessageCircle } from 'lucide-react'
import { PortalPageHeader } from '@/components/portal/portal-page-header'
import { familyWhatsAppGroups } from '@/lib/family-whatsapp-groups'
import { getT } from '@/lib/i18n/server'

export default async function FamilyWhatsAppPage() {
  const t = await getT()
  return <section className="space-y-5">
    <PortalPageHeader icon={<MessageCircle aria-hidden="true" />} title="Grupos de WhatsApp"
      description="Elige tu actividad para abrir la invitación en WhatsApp." />
    <div className="grid gap-3 sm:grid-cols-2">
      {familyWhatsAppGroups.map(group => <a key={group.href} href={group.href} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-navy shadow-sm hover:border-gold focus-visible:outline focus-visible:outline-2">
        <span><strong className="block text-lg">{t(group.label)}</strong>
          <span className="mt-1 block text-sm underline">{t('Abrir invitación en WhatsApp')}</span></span>
        <ArrowUpRight aria-hidden="true" className="h-5 w-5 shrink-0" />
      </a>)}
    </div>
  </section>
}
