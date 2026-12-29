import { getPortalViewer, getFamilyViewScope, familyViewEventVisible, familyViewCalendarFilter } from '@/lib/admin-view'

import { getT } from '@/lib/i18n/server'
import { redirect } from 'next/navigation'
import { MonthlyCalendar, CalendarEvent } from '@/components/ui/monthly-calendar'
import { CalendarDays } from 'lucide-react'
import { PortalPageHeader } from '@/components/portal/portal-page-header'
import { readPortalCalendar } from '@/lib/portal-calendar-read'
import { CalendarUnavailable } from '@/components/portal/calendar-unavailable'

export const dynamic = 'force-dynamic'

export default async function FamilyCalendarPage() {
    const translate = await getT()

    const { supabase, user, view } = await getPortalViewer()

    if (!user) {
        redirect('/')
    }

    // 1. Get the profile of the guardian
    const { data: guardian, error: guardianError } = await supabase
        .from('guardians')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

    // 2. Find children linked to this guardian
    const { data: childrenLinks, error: linkError } = guardian ? await supabase
        .from('child_guardians')
        .select('child_id')
        .eq('guardian_id', guardian.id) : { data: [], error: null }

    const childIds = childrenLinks?.map(link => link.child_id) || []

    // 3. RLS returns only family-visible events related to the guardian's
    // children (team, campus, tournament or general family event).
    let events: CalendarEvent[] = []
    let calendarFailed = Boolean(guardianError || linkError)
    if (!calendarFailed && childIds.length > 0) {
        const rangeStart = new Date()
        rangeStart.setMonth(rangeStart.getMonth() - 6)
        const rangeEnd = new Date()
        rangeEnd.setMonth(rangeEnd.getMonth() + 18)
        const scope = view ? await getFamilyViewScope() : null
        let eventsQuery = supabase
            .from('calendar_events')
            .select('*, categories(name), teams(name)')
            .eq('visibility', 'families')
            .neq('status', 'cancelled')
            .lt('start_date', rangeEnd.toISOString())
            .gt('end_date', rangeStart.toISOString())
            .order('start_date', { ascending: true })
            .order('id')

        if (scope) eventsQuery = eventsQuery.or(familyViewCalendarFilter(scope))
        const { data: rawEvents, failed } = await readPortalCalendar((from, to) => eventsQuery.range(from, to))
        calendarFailed = failed
        events = (rawEvents || []).filter(event => !scope || familyViewEventVisible(event,scope)).map((event) => ({
            id: event.id,
            title: event.title,
            source_type: event.source_type,
            start_date: event.start_date,
            end_date: event.end_date,
            is_all_day: event.is_all_day,
            color: event.color,
            location: event.location,
            category_name: event.teams?.name || event.categories?.name,
        }))
    }

    return (
        <div className="max-w-6xl mx-auto space-y-6">
            <PortalPageHeader icon={<CalendarDays className="h-6 w-6" />} title={translate("Mi calendario")} description={translate("Entrenamientos, partidos, campus y torneos de tus jugadores en un único lugar.")} />

            {calendarFailed ? <CalendarUnavailable /> : translate(childIds.length === 0 ? (
                <div className="bg-white p-8 text-center rounded-xl border border-dashed text-slate-500">
                    {translate("No tienes alumnos vinculados actualmente, por lo que el calendario está vacío.")}</div>
            ) : events.length === 0 ? (
                <div className="bg-white p-8 text-center rounded-xl border border-dashed text-slate-500">
                    {translate("No hay actividades publicadas para tu familia en este periodo.")}</div>
            ) : (
                <div className="bg-white p-4 md:p-6 rounded-xl border shadow-sm">
                    <MonthlyCalendar events={events} />
                </div>
            ))}
        </div>
    )
}
