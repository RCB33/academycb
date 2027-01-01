import { tournamentPricing } from '@/lib/tournament-pricing'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { campusAvailability } from '@/lib/offering'
import { getAcademyOffer, getCampusOffers, getTournamentOffer } from '@/lib/offering-server'

import { getT } from '@/lib/i18n/server'
import { translateMetadata } from '@/lib/i18n/translate'
import { CalendarDays, ClipboardCheck, ExternalLink, FileText, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { EventAccess } from '@/app/(public)/torneos/inscripcion/access'
import { getFamilyContext } from '@/lib/family-context'
import { legacyChristmasTournamentTargets } from '@/lib/christmas-tournaments'
import EnrollmentForm, { type EnrollmentService } from './enrollment-form'

type SearchParams = Promise<{ service?: string; activity?: string; access?: string; verified?: string }>

function parseService(value: string | undefined): EnrollmentService {
    return value === 'campus' || value === 'tournament' ? value : 'academy'
}

export async function generateMetadata() {
    const translate = await getT()
    return translateMetadata({
    title: 'Inscripción',
    description: 'Solicita plaza en Academy Costa Brava.',
}, translate)
}

export default async function InscripcionPage({ searchParams }: { searchParams: SearchParams }) {
    const translate = await getT()

    const params = await searchParams
    if (params.service === 'tournament' && params.activity && Object.hasOwn(tournamentPricing, params.activity)) redirect(`/torneos/${params.activity}/inscripcion`)
    if (params.access === '1') return <div className="min-h-screen bg-slate-50 p-6"><h1 className="text-center text-2xl font-bold">Verifica tu correo para continuar</h1><EventAccess returnTo="/inscripcion?verified=1"/></div>
    if (params.verified === '1') {
        if (!await getFamilyContext()) redirect('/inscripcion?access=1')
        return <div className="mx-auto max-w-xl space-y-5 px-5 py-12">
            <ShieldCheck aria-hidden="true" className="h-12 w-12 text-emerald-700" />
            <h1 className="text-3xl font-black text-navy">{translate('Correo verificado. Continúa tu inscripción.')}</h1>
            <p className="leading-relaxed text-slate-600">{translate('Verificar el correo crea tu acceso. La solicitud se envía cuando completas los datos del jugador y las actividades.')}</p>
            <p className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed">{translate('Para recuperar el borrador, abre el formulario en el navegador donde empezaste. Si sigue abierto, pulsa «Ya he verificado mi correo».')}</p>
            <Link href="/inscripcion" className="flex min-h-12 items-center justify-center rounded-xl bg-gold px-4 py-3 text-center font-bold text-navy">{translate('Abrir el formulario de inscripción')}</Link>
            <p className="text-sm text-slate-500">{translate('Usa este botón si ya no tienes el formulario abierto. No necesitas crear otra cuenta.')}</p>
        </div>
    }
    const [academyOffer, allCampuses, tournaments, family] = await Promise.all([getAcademyOffer(), getCampusOffers(), getTournamentOffer(), getFamilyContext()])
    const campuses = allCampuses.filter(c => campusAvailability(c.public_program).weeks.length > 0)
    const familyPlayers = family?.children || []
    const guardian = family ? { full_name: family.guardianName, email: family.email, phone: family.phone } : null

    return (
        <div className="min-h-screen overflow-hidden bg-slate-50 text-slate-900">
            <section className="relative overflow-hidden bg-navy pb-28 pt-16 md:pb-36 md:pt-24">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-15%,rgba(212,175,55,0.34),transparent_42%),linear-gradient(135deg,#0C2241_0%,#0C2241_54%,#163a6b_100%)]" />
                <div className="absolute -right-28 top-8 h-72 w-72 rounded-full border border-gold/20" />
                <div className="absolute -bottom-40 -left-28 h-96 w-96 rounded-full border border-white/10" />

                <div className="container relative z-10 max-w-5xl">
                    <div className="mx-auto max-w-3xl text-center">
                        <span className="inline-flex items-center gap-2 rounded-full border border-gold/35 bg-gold/10 px-4 py-2 text-sm font-bold text-gold backdrop-blur-sm"><ClipboardCheck className="h-4 w-4" /> {translate(" INSCRIPCIONES ACADEMY")}</span>
                        <h1 className="mt-6 font-heading text-5xl font-black uppercase leading-[0.9] tracking-tight text-white md:text-7xl">{translate("Reserva ")}<span className="text-gold">{translate("tu plaza")}</span></h1>
                        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-200 md:text-lg">{translate("Da el primer paso. Envía los datos básicos y secretaría confirmará disponibilidad, condiciones y siguientes pasos. ")}<span className="font-semibold text-white">{translate("No se realiza ningún cargo ahora.")}</span></p>
                    </div>

                    <div className="mt-12 grid gap-4 md:grid-cols-3">
                        <Info icon={<ClipboardCheck className="h-5 w-5" />} title={translate("Sin pago ahora")} text="Enviar la solicitud no genera ningún cargo ni compromiso." />
                        <Info icon={<CalendarDays className="h-5 w-5" />} title={translate("Atención personal")} text="Secretaría te orienta sobre grupo, horario y disponibilidad." />
                        <Info icon={<ShieldCheck className="h-5 w-5" />} title={translate("Plaza confirmada")} text="Solo formalizamos la inscripción cuando la plaza está validada." />
                    </div>
                </div>
            </section>

            <div className="container relative z-10 -mt-14 max-w-5xl pb-16 md:-mt-20 md:pb-24">
                {translate(parseService(params.service) === 'academy' && <AcademyEnrollmentInfo />)}
                <EnrollmentForm
                    academyOffer={academyOffer}
                    campuses={campuses}
                    tournaments={tournaments}
                    initialService={parseService(params.service)}
                    initialActivityId={legacyChristmasTournamentTargets[params.activity || ''] || params.activity || ''}
                    familyPlayers={familyPlayers}
                    guardian={guardian}
                    verified={!!family}
                />
            </div>
        </div>
    )
}

async function AcademyEnrollmentInfo() {
    const translate = await getT()

    const offer = await getAcademyOffer()
    const plans = offer.plans.map(p => {
        const includesJanuary2027 = p.season_start <= '2027-01-31' && p.season_end >= '2027-01-01'
        const detail = includesJanuary2027
            ? p.description.replace('Primera mensualidad según el día de incorporación:', 'Primera mensualidad fuera de enero de 2027:')
            : p.description
        const hasFee = detail.includes(`Matrícula anual de ${p.enrollment_fee} € solo para nuevos jugadores.`)
        return {
            title: p.name, price: `${p.price} €`, suffix: '/ mes',
            detail: hasFee ? detail : `${detail} Matrícula nuevos jugadores: ${p.enrollment_fee} €.`,
            featured: p.sessions_per_week === 2, includesJanuary2027,
        }
    })

    return (
        <section className="mb-8 rounded-3xl border border-white/15 bg-navy p-6 text-white shadow-2xl shadow-navy/20 md:mb-10 md:p-10" aria-labelledby="academy-enrollment-title">
            <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
                <div>
                    <p className="text-xs font-bold tracking-[0.18em] text-gold uppercase">{translate("Información Academy")}</p>
                    <h2 id="academy-enrollment-title" className="mt-2 font-heading text-4xl font-black uppercase leading-none md:text-5xl">{translate("Precios, horarios y ")}<span className="text-gold">{translate("dossier")}</span></h2>
                    <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 md:text-base">{translate("Consulta todo antes de reservar. Los grupos se organizan por edad y nivel; secretaría confirma el grupo y horario definitivo.")}</p>
                </div>
                <a href="/dossier-tecnificacion-2026-27.pdf" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-gold/45 bg-gold/10 px-5 text-sm font-bold text-gold transition hover:bg-gold hover:text-navy"><FileText className="mr-2 h-4 w-4" /> {translate(" Ver dossier PDF ")}<ExternalLink className="ml-2 h-4 w-4" /></a>
            </div>

            <div className="mt-8 grid gap-3 md:grid-cols-2">
                {translate(plans.map((plan) => (
                    <article key={plan.title} className={`rounded-2xl border p-5 ${plan.featured ? 'border-gold bg-gold text-navy' : 'border-white/15 bg-white/5'}`}>
                        <CalendarDays className={`h-5 w-5 ${plan.featured ? 'text-navy' : 'text-gold'}`} />
                        <h3 className="mt-3 font-heading text-2xl font-bold uppercase">{translate(plan.title)}</h3>
                        <p className={`mt-2 min-h-10 text-xs leading-relaxed ${plan.featured ? 'text-navy/80' : 'text-slate-300'}`}>{translate(plan.detail).replaceAll(' %', '\u00a0%').replaceAll(' €', '\u00a0€')}</p>
                        <p className="mt-4 border-t border-current/20 pt-3"><span className="font-heading text-4xl font-black">{translate(plan.price)}</span><span className="ml-1 text-xs font-bold uppercase">{translate(plan.suffix)}</span></p>
                        {plan.includesJanuary2027 && (
                            <p className="mt-2 text-sm font-semibold leading-relaxed">{translate("Si empiezas del 1 al 8 de enero de 2027, pagas el 100 % porque se recuperan las clases de los festivos. Del 9 al 15 pagas el 75 %, del 16 al 22 el 50 % y del 23 al 31 el 25 %.").replaceAll(' %', '\u00a0%')}</p>
                        )}
                    </article>
                )))}
            </div>

            <p className="mt-5 text-sm text-slate-300">Elige abajo el grupo y horario publicados, la fecha de incorporación y el plan. Verás el importe del primer mes antes de enviar.</p>

            <p className="mt-4 text-center text-xs text-slate-400">{translate("Plan Plus: suplemento de 50 € con recuperación de sesiones y beneficios Academy. Consulta sus condiciones en el dossier.")}</p>
        </section>
    )
}

async function Info({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
    const translate = await getT()

    return <div className="rounded-2xl border border-white/15 bg-white/8 p-5 text-left shadow-lg shadow-navy/15 backdrop-blur-sm"><div className="mb-3 text-gold">{translate(icon)}</div><h2 className="font-bold text-white">{translate(title)}</h2><p className="mt-1 text-sm leading-relaxed text-slate-300">{translate(text)}</p></div>
}
