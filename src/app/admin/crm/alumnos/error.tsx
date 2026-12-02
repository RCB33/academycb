'use client'

export default function PlayersError({reset}:{reset:()=>void}) {
  return <section role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h2 className="text-xl font-bold text-navy">No se ha podido cargar la información</h2><p className="mt-2 text-sm text-slate-600">Vuelve a intentarlo para consultar los datos actualizados de jugadores y cobros.</p><button onClick={reset} className="mt-4 min-h-11 rounded-xl bg-navy px-5 py-3 font-semibold text-white">Reintentar</button></section>
}
