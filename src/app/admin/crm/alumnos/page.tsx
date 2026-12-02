import Link from "next/link";
import { getAdminWorkspace } from "@/lib/admin-workspace";
import { PlayersOverview } from "@/components/management/dashboard";
import { ExportPlayersButton } from "@/components/admin/export-players-button";
import { getPlayerOverview } from "@/lib/player-overview-data";
import { PlayerGeneralView } from "@/components/admin/player-general-view";
import { LayoutGrid, TableProperties } from "lucide-react";
export default async function Players({searchParams}:{searchParams:Promise<{vista?:string;mes?:string}>}) {
  const params=await searchParams;
  const general=params.vista==='general';
  const overview=general?await getPlayerOverview(params.mes):null;
  const data=general?null:await getAdminWorkspace();
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-700">
            Academy Costa Brava
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">
            Jugadores
          </h1>
          <p className="mt-3 text-sm text-slate-500">
            Familias, actividades y cobros reunidos. Revisa el conjunto y abre cada ficha para gestionarlo.
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-3">
        <details className="rounded-xl border bg-white p-3 text-sm"><summary className="cursor-pointer font-semibold text-navy">Descargas Excel</summary><div className="mt-3 flex flex-wrap gap-2"><ExportPlayersButton /><ExportPlayersButton consolidated /></div><p className="mt-2 max-w-xs text-xs text-slate-500">Copia de los datos de la web. Los cambios en Excel no modifican el portal.</p></details>
        <Link
          href="/admin/crm/alumnos/archivo"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border bg-white px-4 py-3 text-sm font-semibold"
        >
          Archivo y herramientas →
        </Link>
        </div>
      </header>
      <nav aria-label="Vista de jugadores" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2">
        <Link aria-current={!general?'page':undefined} href="/admin/crm/alumnos" className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold ${!general?'bg-navy text-white':'text-slate-600 hover:bg-slate-100'}`}><LayoutGrid size={18}/>Fichas de jugadores</Link>
        <Link aria-current={general?'page':undefined} href="/admin/crm/alumnos?vista=general" className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold ${general?'bg-navy text-white':'bg-amber-50 text-navy hover:bg-amber-100'}`}><TableProperties size={18}/>Vista general</Link>
      </nav>
      {overview?<PlayerGeneralView data={overview}/>:data&&<PlayersOverview players={data.players} />}
    </div>
  );
}
