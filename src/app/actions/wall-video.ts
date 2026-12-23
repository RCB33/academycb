'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import { requireTeamWallAccess } from '@/lib/worker-access'
import { videoMime, maxWallVideoBytes, type VideoExtension } from '@/lib/wall-video'

const schema = z.object({
  source: z.enum(['campus', 'admin']),
  authorized: z.literal('yes'),
  id: z.string().uuid(),
  extension: z.enum(['mp4', 'mov', 'webm']),
  body: z.string().trim().min(2).max(1500),
})

// Check the container and video track, including movies with metadata after the frames.
function hasVideo(bytes: Buffer, ext: VideoExtension) {
  if (bytes.length < 24) return false
  if (ext === 'webm') {
    return bytes.readUInt32BE(0) === 0x1a45dfa3 && bytes.subarray(0, 256).includes('webm')
      && ['V_VP8', 'V_VP9', 'V_AV1'].some(codec => bytes.includes(codec))
  }
  if (!['ftyp','moov','mdat','wide','free'].includes(bytes.toString('ascii', 4, 8))) return false
  for (let i = bytes.indexOf('hdlr'); i >= 0; i = bytes.indexOf('hdlr', i + 4)) {
    if (bytes.toString('ascii', i + 12, i + 16) === 'vide') return true
  }
  return false
}

export async function publishWallVideo(form: FormData) {
  const parsed = schema.safeParse(Object.fromEntries(form))
  if (!parsed.success || form.has('photo')) return { success: false, error: 'Revisa el texto y la autorización del vídeo.' }
  const { source, id, extension, body } = parsed.data
  const { user, supabase } = source === 'admin' ? await requireAdmin() : await requireTeamWallAccess()
  const path = user.id + (source === 'campus' ? '/campus/' : '/') + id + '.' + extension
  const existing = () => supabase.from('community_posts').select('id')
    .eq('id', id).eq('author_user_id', user.id).eq('media_path', path).maybeSingle()
  const previous = await existing()
  if (previous.error) return { success: false, error: 'No se pudo comprobar la publicación. Vuelve a intentarlo.' }
  if (previous.data) return { success: true }

  const bucket = supabase.storage.from('community-wall')
  const { data: file, error: downloadError } = await bucket.download(path)
  if (downloadError || !file) return { success: false, error: 'No se pudo leer el vídeo. Vuelve a intentarlo.' }
  if (!file.size || file.size > maxWallVideoBytes || file.type.split(';')[0] !== videoMime[extension]
      || !hasVideo(Buffer.from(await file.arrayBuffer()), extension)) {
    await bucket.remove([path])
    return { success: false, error: 'Selecciona un vídeo MP4, MOV o WebM válido de hasta 20 MB.' }
  }

  const { error } = await supabase.from('community_posts').insert({
    id, author_user_id: user.id, child_id: null, body, media_path: path, media_type: 'video',
    video_authorized: true, visibility: 'community', status: 'published', published_at: new Date().toISOString(),
  })
  if (error) {
    const check = await existing()
    if (check.data) return { success: true }
    if (!check.error) await bucket.remove([path])
    return { success: false, error: 'No se pudo publicar el vídeo. Vuelve a intentarlo.' }
  }
  revalidatePath('/equipo/muro')
  revalidatePath('/admin/muro')
  revalidatePath('/portal/muro')
  return { success: true }
}
