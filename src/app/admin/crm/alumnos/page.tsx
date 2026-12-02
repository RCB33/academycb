import Link from "next/link";
import { getAdminWorkspace } from "@/lib/admin-workspace";
import { PlayersOverview } from "@/components/management/dashboard";
import { ExportPlayersButton } from "@/components/admin/export-players-button";
export default async function Players() {
  const data = await getAdminWorkspace();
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
            Los datos de sus tutores, actividades y pagos están en la ficha de cada jugador.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
        <ExportPlayersButton />
        <ExportPlayersButton consolidated />
        <Link
          href="/admin/crm/alumnos/archivo"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border bg-white px-4 py-3 text-sm font-semibold"
        >
          Archivo y herramientas →
        </Link>
        </div>
      </header>
      <p className="text-sm text-slate-500">El Excel incluye todos los jugadores sin archivar y sus tutores, sin solicitudes pendientes. Es una copia: los cambios en Excel no modifican el portal.</p>
      <p className="text-sm text-slate-500">Para cruzar las altas con los formularios recibidos, descarga el consolidado web: añade las solicitudes de todas las secciones y sus estados. No incluye formularios externos anteriores.</p>
      <PlayersOverview players={data.players} />
    </div>
  );
}
