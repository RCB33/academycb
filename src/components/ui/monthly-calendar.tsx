'use client'
import { useT } from '@/lib/i18n/client'


import { useState } from 'react'
import {
    format,
    addMonths,
    subMonths,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    isSameMonth,
    isSameDay,
    addDays,
    parseISO
} from 'date-fns'
import { ca, es, enGB } from 'date-fns/locale'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Match the Madrid time shown in the event dialog even on devices abroad.
const madridDay = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit'
})

export interface CalendarEvent {
    id: string
    title: string
    start_date: string // ISO
    end_date: string   // ISO
    is_all_day?: boolean
    color?: string
    location?: string
    source_type?: string
    category_name?: string
    worker_name?: string
}

interface MonthlyCalendarProps {
    events: CalendarEvent[]
    onDateClick?: (date: Date) => void
    onEventClick?: (event: CalendarEvent) => void
}

export function MonthlyCalendar({ events, onDateClick, onEventClick }: MonthlyCalendarProps) {
    const translate = useT()

    const today = parseISO(madridDay.format(new Date()))
    const [currentMonth, setCurrentMonth] = useState(today)

    const [selected, setSelected] = useState<CalendarEvent | null>(null)

    const renderHeader = () => {
        return (
            <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl md:text-2xl font-bold text-navy capitalize">
                    {translate(format(currentMonth, 'MMMM yyyy', { locale: translate.locale === 'ca-ES' ? ca : translate.locale === 'en-GB' ? enGB : es }))}
                </h2>
                <div className="flex gap-2">
                    <Button variant="outline" size="icon" aria-label={translate("Mes anterior")} onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
                        <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" aria-label={translate("Mes siguiente")} onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
                        <ChevronRight className="h-4 w-4" />
                    </Button>
                </div>
            </div>
        )
    }

    const renderDays = () => {
        const days = []
        const startDate = startOfWeek(currentMonth, { weekStartsOn: 1 }) // Monday

        for (let i = 0; i < 7; i++) {
            days.push(
                <div key={i} className="text-center font-semibold text-sm text-slate-500 py-2 capitalize">
                    {translate(format(addDays(startDate, i), 'EEEE', { locale: translate.locale === 'ca-ES' ? ca : translate.locale === 'en-GB' ? enGB : es }).slice(0, 3))}
                </div>
            )
        }
        return <div className="grid grid-cols-7 mb-2">{translate(days)}</div>
    }

    const renderCells = () => {
        const monthStart = startOfMonth(currentMonth)
        const monthEnd = endOfMonth(monthStart)
        const startDate = startOfWeek(monthStart, { weekStartsOn: 1 })
        const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 })

        // Events end at an exclusive instant, often midnight after the last day.
        const ranges = events.flatMap(event => {
            const start = parseISO(event.start_date).getTime()
            const end = parseISO(event.end_date).getTime()
            if (!Number.isFinite(start) || !Number.isFinite(end)) return []
            return [{ event, first: madridDay.format(start), last: madridDay.format(Math.max(start, end - 1)) }]
        })
        const rows = []
        let days = []
        let day = startDate
        let formattedDate = ''

        while (day <= endDate) {
            for (let i = 0; i < 7; i++) {
                formattedDate = format(day, 'd')
                const cloneDay = day

                const dayKey = format(cloneDay, 'yyyy-MM-dd')
                const dayEvents = ranges.filter(({ first, last }) => first <= dayKey && dayKey <= last)
                    .map(({ event }) => event)

                days.push(
                    <div
                        key={day.toString()}
                        className={cn(
                            "min-h-[100px] md:min-h-[120px] p-1 md:p-2 border border-slate-100 bg-white transition-colors flex flex-col gap-1",
                            !isSameMonth(day, monthStart) && "bg-slate-50 text-slate-400 opacity-50",
                            onDateClick && "cursor-pointer hover:bg-slate-50",
                            isSameDay(day, today) && "ring-2 ring-inset ring-gold/50 bg-gold/5"
                        )}
                        onClick={() => onDateClick && onDateClick(cloneDay)}
                    >
                        <div className="flex justify-end">
                            <span className={cn(
                                "text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full",
                                isSameDay(day, today) ? "bg-navy text-white" : "text-slate-700"
                            )}>
                                {translate(formattedDate)}
                            </span>
                        </div>
                        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-1 mt-1">
                            {translate(dayEvents.map((evt) => (
                                <button type="button" aria-haspopup={onEventClick ? undefined : "dialog"}
                                    key={evt.id}
                                    onClick={(e) => {
                                        e.stopPropagation()
                                        if (onEventClick) onEventClick(evt)
                                        else setSelected(evt)
                                    }}
                                    className="block w-full min-h-11 text-left text-white text-[10px] md:text-xs rounded-md px-1.5 py-1 truncate cursor-pointer hover:brightness-90 transition-all border-l-2 border-white/20"
                                    style={{ backgroundColor: evt.color || '#1e3a8a' }}
                                    title={translate(evt.title)}
                                >
                                    <span className="block font-semibold truncate">{translate(evt.title)}</span>
                                    <span className="flex justify-between mt-0.5 opacity-90 truncate">
                                        <span className="shrink-0">{translate(evt.is_all_day ? 'Todo el día' : new Date(evt.start_date).toLocaleTimeString(translate.locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }))}</span>
                                        {translate(evt.category_name && <span className="font-mono bg-black/20 px-1 rounded truncate ml-1">{translate(evt.category_name)}</span>)}
                                    </span>
                                </button>
                            )))}
                        </div>
                    </div>
                )
                day = addDays(day, 1)
            }
            rows.push(
                <div className="grid grid-cols-7" key={day.toString()}>
                    {translate(days)}
                </div>
            )
            days = []
        }
        return <div className="border border-slate-100 rounded-lg overflow-hidden shadow-sm">{translate(rows)}</div>
    }

    return (
        <div className="w-full">
            {translate(renderHeader())}
            {translate(renderDays())}
            {translate(renderCells())}
            {selected && <CalendarDetails event={selected} onClose={() => setSelected(null)} />}
        </div>
    )
}

function CalendarDetails({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
    const t = useT()
    const zone = { timeZone: 'Europe/Madrid' }
    const start = parseISO(event.start_date)
    // All-day events end at midnight following their last day.
    const end = new Date(parseISO(event.end_date).getTime() - (event.is_all_day ? 1 : 0))
    const date = (d: Date) => d.toLocaleDateString(t.locale, { ...zone, dateStyle: 'long' })
    const time = (d: Date) => d.toLocaleTimeString(t.locale, { ...zone, hour: '2-digit', minute: '2-digit' })

    return (
        <dialog ref={node => { if (node && !node.open) node.showModal() }} onClose={onClose}
            aria-labelledby="calendar-event-title"
            className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-6 text-navy shadow-lg backdrop:bg-navy/60">
            <h2 id="calendar-event-title" className="break-words text-xl font-bold">{t(event.title)}</h2>
            <p className="mt-4 font-semibold">{date(start)}{date(start) !== date(end) && <> – {date(end)}</>}</p>
            <p>{event.is_all_day ? t('Todo el día') : time(start) + ' – ' + time(end)}</p>
            {event.category_name && <p className="mt-3 break-words">{event.category_name}</p>}
            {event.location && <p className="break-words">{event.location}</p>}
            {event.source_type === 'campus' && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm">
                {t('Estas fechas corresponden al campus completo. Tu inscripción indica las semanas elegidas.')}
            </p>}
            <form method="dialog" className="mt-5">
                <Button type="submit" className="min-h-11 w-full">{t('Cerrar')}</Button>
            </form>
        </dialog>
    )
}
