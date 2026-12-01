import { getWorkerAcademyPlayers } from '@/lib/worker-workspace'
import { AcademyDirectory } from '../workspace-client'
export default async function AcademyStaffPage() {
 const players=await getWorkerAcademyPlayers()
 return <><h1 className="text-3xl font-black">Jugadores de Academy</h1><p className="text-slate-600">Consulta su perfil deportivo. Las convocatorias se preparan en Torneos.</p><AcademyDirectory players={players}/></>
}
