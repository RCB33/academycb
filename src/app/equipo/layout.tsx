import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireWorkerAccess } from '@/lib/worker-access'
import { WORKER_SECTIONS } from '@/lib/roles'
export default async function WorkerLayout({children}:{children:React.ReactNode}) {
    const {sections,role}=await requireWorkerAccess()
    async function signOut() { 'use server'; const db=await createClient(); await db.auth.signOut(); redirect('/portal') }
    const paths={academy:'academy',campus:'campus',tournaments:'torneos'}
    return <div className="min-h-screen bg-slate-50 text-slate-900"><header className="border-b bg-slate-950 text-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 p-5"><Link href="/equipo" className="font-black tracking-tight">ACADEMY <span className="text-yellow-400">· Equipo</span></Link><div className="flex gap-4 text-sm">{role==='admin'&&<Link href="/admin/torneos" className="underline">Volver a administración</Link>}<form action={signOut}><button className="underline">Cerrar sesión</button></form></div></div></header><nav aria-label="Secciones de trabajo" className="mx-auto flex max-w-6xl flex-wrap gap-3 px-5 pt-5">{WORKER_SECTIONS.filter(s=>sections.includes(s.value)).map(s=><Link className="rounded-full border bg-white px-5 py-2 font-semibold hover:bg-yellow-100" key={s.value} href={`/equipo/${paths[s.value]}`}>{s.label}</Link>)}{sections.length > 0 && <Link href="/equipo/muro" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 py-2 font-bold text-navy hover:bg-yellow-300">Muro Academy</Link>}</nav><main className="mx-auto max-w-6xl space-y-6 p-5 md:p-8">{children}</main></div>
}
