import { hasFamilyPortalAccess } from '@/lib/family-portal-access'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { canAccessAdminPath, getRoleHome, isAppRole } from '@/lib/roles'
import { portalReturnPath } from '@/lib/portal-return'

// Routes that don't require any authentication
const PUBLIC_ROUTES = [
  '/',
  '/academia',
  '/campus',
  '/campus/inscripcion',
  '/torneos',
  '/tienda',
  '/contacto',
  '/inscripcion',
  '/inscripcion/estado',
  '/portal/establecer-contrasena',
  '/portal/codigo',
  '/terminos',
  '/aviso-legal',
  '/autorizacion-imagen',
  '/privacidad',
  '/privacidad-app',
  '/condiciones-app',
  '/cookies',
  '/bienvenida',
  '/pago/resultado',
  '/robots.txt',
  '/sitemap.xml',
  '/manifest.webmanifest',
]

// Prefixes that are always public
const PUBLIC_PREFIXES = [
  '/pago/tienda/',
  '/player/public/',
  '/torneos/',
  '/api/',
  '/auth/',
  '/_next/',
  '/favicon.ico',
]

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: Do not add code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it hard
  // to debug random user logouts.

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Refresh/removal cookies must survive redirects, including an expired
  // session's redirect to login. Otherwise the browser retries stale tokens.
  const redirectWithSession = (url: URL) => {
    const response = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie))
    return response
  }

  // The verification handoff has a separate, email-bound proof. A later guest
  // on this browser must not inherit the previous guest's draft after logout.
  if (user && request.cookies.has('academy-draft-session')) supabaseResponse.cookies.delete('academy-draft-session')

  const pathname = request.nextUrl.pathname

  // Previewing another area never turns an administrator into its account owner.
  // Keep mutations on the admin surface; view selection is a separately checked endpoint.
  const referrer = request.headers.get('referer')
  let fromView = false
  try { const ref = new URL(referrer || ''); fromView = ref.host === request.headers.get('host') && /^\/(portal|coach)(\/|$)/.test(ref.pathname) } catch {}
  if (user && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && pathname !== '/api/admin/view' && (/^\/(portal|coach)(\/|$)/.test(pathname) || (pathname.startsWith('/api/') && fromView))) {
    const { data: actor } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (actor?.role === 'admin') return NextResponse.json({error:'Vista de consulta. Vuelve a administración para realizar cambios.'}, {status:403})
  }

  // --- Check if route is public ---
  const isPublicRoute = PUBLIC_ROUTES.includes(pathname)
  const isPublicPrefix = PUBLIC_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  )
  const isStaticAsset = /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|pdf)$/.test(pathname)

  if (isPublicRoute || isPublicPrefix || isStaticAsset) {
    return supabaseResponse
  }

  // --- Portal login page: /portal (exact) is the login page ---
  if (pathname === '/portal') {
    // If already logged in, redirect to dashboard
    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()
      const url = request.nextUrl.clone()
      url.pathname = (profile?.role==='guardian' && portalReturnPath(request.nextUrl.searchParams.get('next'))) || getRoleHome(isAppRole(profile?.role) ? profile.role : null)
      if ((!profile?.role || profile.role === 'guardian') && !await hasFamilyPortalAccess(supabase, user)) url.pathname = '/inscripcion/estado'
      url.search = ''
      return redirectWithSession(url)
    }
    return supabaseResponse
  }

  // --- From here, all routes require authentication ---
  if (!user) {
    const url = request.nextUrl.clone()
    url.pathname = '/portal'
    url.search = ''
    const returnTo=portalReturnPath(pathname)
    if(returnTo)url.searchParams.set('next',returnTo)
    return redirectWithSession(url)
  }

  // The employee area has its own server-side per-section guards on every read/action.
  if (pathname === '/equipo' || pathname.startsWith('/equipo/')) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    const role = isAppRole(profile?.role) ? profile.role : null
    if (role !== 'admin' && role !== 'section_manager') {
      const url = request.nextUrl.clone(); url.pathname = getRoleHome(role); url.search = ''
      return redirectWithSession(url)
    }
  }

  // --- Internal routes: every role receives only its explicit work area ---
  if (pathname.startsWith('/admin')) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = isAppRole(profile?.role) ? profile.role : null
    if (!canAccessAdminPath(role, pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = getRoleHome(role)
      return redirectWithSession(url)
    }
    return supabaseResponse
  }

  // --- Coach routes: only assigned coaches and administrators ---
  if (pathname.startsWith('/coach')) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const allowedRoles = ['coach', 'admin']
    if (!profile?.role || !allowedRoles.includes(profile.role)) {
      const url = request.nextUrl.clone()
      url.pathname = getRoleHome(isAppRole(profile?.role) ? profile.role : null)
      return redirectWithSession(url)
    }
    return supabaseResponse
  }

  // --- Family portal: internal workers must not fall into the guardian UI ---
  if (pathname.startsWith('/portal/')) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    const role = isAppRole(profile?.role) ? profile.role : null
    if ((!role || role === 'guardian') && !await hasFamilyPortalAccess(supabase, user)) {
      const url = request.nextUrl.clone()
      url.pathname = '/inscripcion/estado'
      url.search = ''
      return redirectWithSession(url)
    }
    if (role && role !== 'guardian' && role !== 'admin') {
      const url = request.nextUrl.clone()
      url.pathname = getRoleHome(role)
      return redirectWithSession(url)
    }
  }

  return supabaseResponse
}
