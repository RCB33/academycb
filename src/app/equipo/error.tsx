'use client'
import Link from 'next/link'
export default function WorkerError({reset}:{reset:()=>void}) {
 return <div className="space-y-4 rounded-xl border bg-white p-6"><h1 className="text-xl font-bold">No se puede abrir esta sección</h1><p>Comprueba con administración que tu acceso y los permisos de esta sección estén activos.</p><div className="flex gap-4"><button onClick={reset} className="font-bold underline">Reintentar</button><Link href="/equipo" className="underline">Volver a mi espacio</Link><Link href="/portal" className="underline">Acceso</Link></div></div>
}
