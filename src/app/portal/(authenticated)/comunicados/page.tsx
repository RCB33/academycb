import { getPortalViewer, getFamilyViewScope } from '@/lib/admin-view'

import { getT } from '@/lib/i18n/server'
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Bell, Calendar as CalendarIcon, Megaphone } from "lucide-react"
import { redirect } from 'next/navigation'
import { PortalPageHeader } from '@/components/portal/portal-page-header'

export const dynamic = 'force-dynamic'

export default async function ComunicadosWallPage() {
    const translate = await getT()

    const { supabase, user, view } = await getPortalViewer()

    if (!user) redirect('/portal')

    const retry = (
        <div role="alert" className="mx-auto max-w-3xl rounded-xl border border-amber-300 bg-amber-50 p-5 text-navy">
            <p>{translate("No se han podido cargar los comunicados.")}</p>
            <form method="get" action="/portal/comunicados">
                <button type="submit" className="mt-2 inline-flex min-h-11 items-center font-semibold underline">
                    {translate("Volver a intentar")}
                </button>
            </form>
        </div>
    )
    const { data: guardian, error: guardianError } = await supabase.from('guardians').select('id').eq('user_id', user.id).maybeSingle()
    if (guardianError) return retry

    if (!guardian) {
        return (
            <div className="text-center py-20">
                <Megaphone className="h-12 w-12 text-slate-300 mx-auto mb-4" />
                <h2 className="text-2xl font-bold mb-2">{translate("Muro de Comunicados")}</h2>
                <p className="text-muted-foreground">{translate("Tu usuario no está asociado a ningún tutor para ver los comunicados.")}</p>
            </div>
        )
    }

    const scope = view ? await getFamilyViewScope() : null
    const names = new Set(scope?.children.flatMap(c => [c.category,c.team].flatMap(r => Array.isArray(r) ? r : [r]).filter(Boolean).map(r => r!.name)) || [])
    let query = supabase.from('broadcast_logs').select('*').eq('channel','portal')
    if (view) {
        const categories = ['Todos',...names].filter((name): name is string => typeof name === 'string').map(name => JSON.stringify(name)).join(',')
        query = query.or(`recipient_user_ids.cs.{${user.id}},and(recipient_user_ids.is.null,category_name.in.(${categories}))`)
    }
    const { data: messages, error } = await query.order('created_at',{ascending:false}).limit(30)
    if (error) return retry

    return (
        <div className="max-w-3xl mx-auto space-y-6">
            <PortalPageHeader icon={<Megaphone className="h-6 w-6" />} title={translate("Comunicados")} description={translate("Avisos oficiales de Academy y de los equipos de tus jugadores.")} />

            <aside className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gold/30 bg-white p-5"><div><h2 className="font-bold text-navy">{translate('¿Tienes una consulta?')}</h2><p className="mt-1 text-sm text-slate-500">{translate('Aquí recibes los avisos del equipo. Para responder o consultar algo sobre tu jugador, escribe a Academy por WhatsApp.')}</p></div><a href="https://wa.me/34691179600" target="_blank" rel="noopener noreferrer" className="rounded-xl bg-navy px-4 py-3 text-sm font-bold text-white">{translate('Escribir a Academy')} →</a></aside>
            <div className="space-y-6 mt-8">
                {translate((!messages || messages.length === 0) ? (
                    <Card className="border-dashed border-2 bg-slate-50 border-slate-200">
                        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                            <Bell className="h-12 w-12 text-slate-300 mb-4 opacity-50" />
                            <p className="text-slate-500 font-bold text-lg">{translate("No hay comunicados recientes")}</p>
                            <p className="text-slate-400 text-sm mt-1">{translate("Los avisos importantes aparecerán aquí.")}</p>
                        </CardContent>
                    </Card>
                ) : (
                    messages.map((msg) => (
                        <Card key={msg.id} className="border-none shadow-md hover:shadow-lg transition-shadow overflow-hidden group">
                            <div className="h-2 w-full bg-gold" />
                            <CardHeader className="pb-3 border-b border-slate-50">
                                <div className="flex justify-between items-start">
                                    <div className="flex items-center gap-2">
                                        <div className="h-10 w-10 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                                            <span className="text-lg">{translate("📢")}</span>
                                        </div>
                                        <div>
                                            <CardTitle className="text-base font-bold text-slate-900">
                                                {translate("Aviso del Club")}</CardTitle>
                                            <div className="flex items-center gap-2 text-xs text-slate-500 mt-1 font-medium">
                                                <CalendarIcon className="h-3 w-3" />
                                                {translate(new Date(msg.created_at).toLocaleDateString(translate.locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }))}
                                                <span className="w-1 h-1 bg-slate-300 rounded-full mx-1" />
                                                <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-bold uppercase tracking-wider text-[9px] border border-slate-200">
                                                    {translate("Para: ")}{translate(msg.category_name)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="pt-4">
                                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                    {translate(msg.message)}
                                </p>
                            </CardContent>
                        </Card>
                    ))
                ))}
            </div>
        </div>
    )
}
