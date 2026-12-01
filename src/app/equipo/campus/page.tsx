import { getWorkerCampus } from '@/lib/worker-workspace'
export default async function StaffCampusPage() {
 const rows=await getWorkerCampus()
 return <><h1 className="text-3xl font-black">Participantes de Campus</h1><p className="text-slate-600">Listado y contacto de emergencia para la organización.</p><div className="grid gap-4 md:grid-cols-2">{rows.map(r=>{const c=Array.isArray(r.child)?r.child[0]:r.child;const campus=Array.isArray(r.campus)?r.campus[0]:r.campus;return <article key={r.id} className="space-y-2 rounded-2xl border bg-white p-5"><h2 className="text-xl font-bold">{c?.full_name}</h2><p>{campus?.name} · {campus?.start_date} – {campus?.end_date}</p><p>{campus?.location}</p><p>Nacimiento: {c?.birth_date||'Pendiente'} · {c?.club_category||'Categoría pendiente'}</p><p>Talla: {r.tshirt_size||'Pendiente'}</p><p>Emergencia: {r.emergency_contact||'Pendiente'} · {r.emergency_phone||'Pendiente'}</p></article>})}</div>{!rows.length&&<p>No hay participantes registrados.</p>}</>
}
