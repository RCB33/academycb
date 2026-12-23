import { signWallMedia } from '@/lib/wall-media-server'
import { requireAdmin } from '@/lib/auth'
import { WallModeration } from './wall-moderation'

export const dynamic = 'force-dynamic'

export default async function AdminWallPage() {
    const { supabase } = await requireAdmin()
    const { data: posts } = await supabase.from('community_posts').select('*').order('created_at', { ascending: false }).limit(100)
    const { data: engagement } = await supabase.rpc('community_post_engagement', { post_ids: (posts || []).filter(p=>p.visibility==='community'&&p.status==='published').map(p=>p.id) })
    const published = (posts || []).filter(post => post.status === 'published')
    const mediaFor = await signWallMedia(supabase, published.filter(post => post.photo_count > 1 || post.media_type === 'video'))
    return <WallModeration engagement={engagement || []} initialPosts={published.map(post => ({...post, urls: mediaFor(post)}))} />
}
