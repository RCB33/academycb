export const APP_ROLES = ['admin', 'staff', 'finance', 'marketing', 'guardian', 'coach', 'section_manager'] as const

export type AppRole = (typeof APP_ROLES)[number]
// Solo un administrador ya autenticado puede asignar estos roles desde la
// gestión de trabajadores. Incluimos `admin` para responsables de absoluta
// confianza, como dirección o secretaría con control total de la academia.
export type WorkerAccessRole = Exclude<AppRole, 'guardian'>

export const WORKER_ACCESS_ROLES: Array<{
    value: WorkerAccessRole
    label: string
    description: string
}> = [
    { value: 'section_manager', label: 'Responsable de secciones', description: 'Secciones marcadas y Muro Academy. Puede ver la comunidad, publicar fotos y borrar solo sus publicaciones. Sin finanzas ni configuración general.' },
    { value: 'admin', label: 'Administrador total', description: 'Acceso completo a gestión, finanzas, ajustes, usuarios y permisos. Asignar solo a personal de máxima confianza.' },
    { value: 'coach', label: 'Entrenador', description: 'Acceso deportivo compartido: todos los jugadores, sesiones, asistencia y evaluaciones. Sin finanzas.' },
    { value: 'staff', label: 'Coordinación', description: 'Gestiona el calendario general y la operativa diaria.' },
    { value: 'finance', label: 'Finanzas', description: 'Accede exclusivamente al control económico.' },
    { value: 'marketing', label: 'Marketing', description: 'Gestiona solicitudes web y contactos comerciales.' },
]

export function isAppRole(value: unknown): value is AppRole {
    return typeof value === 'string' && APP_ROLES.includes(value as AppRole)
}

export function getRoleHome(role: AppRole | null | undefined) {
    switch (role) {
        case 'admin':
            return '/admin/dashboard'
        case 'section_manager':
            return '/equipo'
        case 'staff':
            return '/admin/calendario'
        case 'finance':
            return '/admin/finanzas'
        case 'marketing':
            return '/admin/leads'
        case 'coach':
            return '/coach'
        default:
            return '/portal/dashboard'
    }
}

export function canAccessAdminPath(role: AppRole | null | undefined, pathname: string) {
    if (role === 'admin') return true
    if (role === 'staff') return pathname === '/admin/calendario' || pathname.startsWith('/admin/calendario/')
    if (role === 'finance') return pathname === '/admin/finanzas' || pathname.startsWith('/admin/finanzas/')
    if (role === 'marketing') return pathname === '/admin/leads' || pathname.startsWith('/admin/leads/')
    return false
}

export function getRoleLabel(role: AppRole | null | undefined) {
    switch (role) {
        case 'section_manager': return 'Responsable de secciones'
        case 'admin': return 'Administrador'
        case 'staff': return 'Coordinación'
        case 'finance': return 'Finanzas'
        case 'marketing': return 'Marketing'
        case 'coach': return 'Entrenador'
        default: return 'Familia'
    }
}

export const WORKER_SECTIONS = [{value:'academy',label:'Academy',description:'Consultar jugadores y su perfil deportivo.'},{value:'campus',label:'Campus',description:'Revisar y validar solicitudes, consultar participantes y organizar el campus.'},{value:'tournaments',label:'Torneos',description:'Revisar solicitudes, validar deportivamente y organizar convocatorias.'}] as const
export type WorkerSection = (typeof WORKER_SECTIONS)[number]['value']
