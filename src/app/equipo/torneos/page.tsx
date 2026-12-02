import { getWorkerAcademyPlayers, getSportApplicants, getWorkerTournaments } from '@/lib/worker-workspace'
import { requireWorkerAccess } from '@/lib/worker-access'
import { TournamentWorkspace } from '../workspace-client'
export default async function StaffTournamentPage() {
 const {sections}=await requireWorkerAccess('tournaments')
 const [applicants,tournaments,players]=await Promise.all([getSportApplicants(),getWorkerTournaments(),sections.includes('academy')?getWorkerAcademyPlayers():Promise.resolve([])])
 return <><h1 className="text-3xl font-black">Torneos · Solicitudes y participantes</h1><p className="text-slate-600">Revisa y valida las solicitudes de las familias, organiza equipos y prepara convocatorias. Revisa el importe y acepta la plaza sin otra aprobación de Karen. Guardar notas deportivas es un borrador; aceptar la plaza no acredita el ingreso.</p><TournamentWorkspace applicants={applicants} tournaments={tournaments} players={players} canNominate={sections.includes('academy')}/></>
}
