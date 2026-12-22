import Link from 'next/link'
import { requireWorkerAccess } from '@/lib/worker-access'
import { CampusWall } from './campus-wall'

const pageSize = 24

export default async function CampusWallPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const { supabase, user } = await requireWorkerAccess('campus')
  const requested = Number((await searchParams).pagina)
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1
  const start = (page - 1) * pageSize
  const { data, error } = await supabase.from('community_posts')
    .select('id,body,media_path,published_at')
    .eq('author_user_id', user.id).is('child_id', null).eq('status', 'published')
    .eq('media_type', 'image').like('media_path', `${user.id}/campus/%.webp`)
    .order('published_at', { ascending: false }).order('id').range(start, start + pageSize)
  if (error) throw new Error('No se pudieron consultar tus fotos de Campus.')
  const posts = data.slice(0, pageSize)
  const { data: urls } = posts.length
    ? await supabase.storage.from('community-wall').createSignedUrls(posts.map(post => post.media_path), 900)
    : { data: [] }
  const photos = posts.map(post => ({
    id: post.id, body: post.body, date: post.published_at,
    url: urls?.find(item => item.path === post.media_path)?.signedUrl || null,
  }))
  return <>
    <Link href="/equipo/campus" className="font-semibold underline">← Volver a Campus</Link>
    <h1 className="text-3xl font-black text-navy">Muro Academy · Campus</h1>
    <CampusWall photos={photos} page={page} />
    <nav className="flex gap-6 font-bold" aria-label="Páginas de mis fotos">
      {page > 1 && <Link href={`?pagina=${page - 1}`}>← Más recientes</Link>}
      {data.length > pageSize && <Link href={`?pagina=${page + 1}`}>Anteriores →</Link>}
    </nav>
  </>
}
