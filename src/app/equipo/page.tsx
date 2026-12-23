import Link from 'next/link'
import { requireWorkerAccess } from '@/lib/worker-access'
import { WORKER_SECTIONS } from '@/lib/roles'
export default async function WorkerHome() {
 const {sections}=await requireWorkerAccess()
 const paths={academy:'academy',campus:'campus',tournaments:'torneos'}
 return <><h1 className="text-3xl font-black">Tu espacio de trabajo</h1><p className="text-slate-600">Jugadores, participantes y organización deportiva.</p><div className="grid gap-5 md:grid-cols-3">{WORKER_SECTIONS.filter(s=>sections.includes(s.value)).map(s=><Link key={s.value} href={`/equipo/${paths[s.value]}`} className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="mb-3 text-xl font-bold">{s.label} →</h2><p>{s.description}</p></Link>)}{sections.length > 0 && <Link href="/equipo/muro" className="rounded-2xl bg-navy p-6 text-white shadow-sm"><h2 className="mb-3 text-xl font-bold text-gold">Muro Academy →</h2><p>Ver las publicaciones de la comunidad y compartir fotos.</p></Link>}</div>{!sections.length&&<p>No tienes secciones asignadas. Pide al administrador que configure tus permisos.</p>}</>
}
