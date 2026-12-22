import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { wallPhotoPaths } from '@/lib/wall-photos'

type Post = { media_path: string | null; photo_count?: number | null }

export async function signWallMedia(db: SupabaseClient, posts: Post[]) {
  const paths = posts.flatMap(p => p.media_path ? wallPhotoPaths(p.media_path, p.photo_count) : [])
  const signed = new Map<string, string>()
  for (let start = 0; start < paths.length; start += 100) {
    const { data } = await db.storage.from('community-wall').createSignedUrls(paths.slice(start, start + 100), 900)
    for (const item of data || []) {
      if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl)
    }
  }
  return (post: Post) => post.media_path
    ? wallPhotoPaths(post.media_path, post.photo_count).map(path => signed.get(path) || null)
    : []
}
