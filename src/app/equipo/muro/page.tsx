import { teamWallPaths } from '@/lib/wall-photos'
import Link from 'next/link'
import { signWallMedia } from '@/lib/wall-media-server'
import { requireTeamWallAccess } from '@/lib/worker-access'
import { TeamWall } from './team-wall'

const pageSize = 12

export default async function TeamWallPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const { supabase, user } = await requireTeamWallAccess()
  const requested = Number((await searchParams).pagina)
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1
  const start = (page - 1) * pageSize
  const { data, error } = await supabase.from('community_posts')
    .select('id,author_user_id,child_id,body,media_type,media_path,photo_count,published_at,created_at')
    .eq('visibility', 'community').eq('status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false })
    .range(start, start + pageSize)
  if (error) throw new Error('No se pudo consultar el Muro Academy.')
  const posts = data.slice(0, pageSize)
  const mediaFor = await signWallMedia(supabase, posts)
  const entries = posts.map(post => ({
    id: post.id, body: post.body, date: post.published_at || post.created_at,
    urls: mediaFor(post), video: post.media_type === 'video',
    author: post.child_id ? 'Familia Academy' : 'Academy Costa Brava',
    canRemove: post.author_user_id === user.id && !post.child_id &&
      teamWallPaths(user.id, post.id).includes(post.media_path),
  }))
  return <div className="mx-auto max-w-2xl space-y-5">
    <h1 className="text-3xl font-black text-navy">Muro Academy</h1>
    <TeamWall posts={entries} page={page} />
    <nav className="flex justify-between gap-6 font-bold text-navy" aria-label="Páginas del muro">
      {page > 1 && <Link className="py-3" href={`?pagina=${page - 1}`}>← Más recientes</Link>}
      {data.length > pageSize && <Link className="ml-auto py-3" href={`?pagina=${page + 1}`}>Anteriores →</Link>}
    </nav>
  </div>
}
