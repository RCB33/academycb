'use server'

import { revalidatePath } from 'next/cache'
import sharp from 'sharp'
import { z } from 'zod'
import { requireAdmin, requireUser } from '@/lib/auth'
import { requireWorkerAccess } from '@/lib/worker-access'
import { maxWallPhotos, wallPhotoPaths } from '@/lib/wall-photos'

const base = z.object({ id: z.string().uuid(), body: z.string().trim().min(2).max(1500) })
const schema = z.discriminatedUnion('source', [
  base.extend({ source: z.literal('family'), child_id: z.string().uuid(), visibility: z.enum(['private', 'community']) }),
  base.extend({ source: z.literal('campus'), authorized: z.literal('yes') }),
  base.extend({ source: z.literal('admin') }),
])

export async function publishWallAlbum(form: FormData) {
  const parsed = schema.safeParse(Object.fromEntries(form))
  const files = form.getAll('photo')
  if (!parsed.success || files.length < 2 || files.length > maxWallPhotos) {
    return { success: false, error: 'Revisa el texto y las fotos de la publicación.' }
  }
  const input = parsed.data
  const { supabase, user } = input.source === 'campus' ? await requireWorkerAccess('campus')
    : input.source === 'admin' ? await requireAdmin() : await requireUser()
  const cover = `${user.id}/${input.source === 'campus' ? 'campus/' : ''}${input.id}.webp`
  const paths = wallPhotoPaths(cover, files.length)
  const existing = () => supabase.from('community_posts').select('id')
    .eq('id', input.id).eq('author_user_id', user.id).eq('media_path', cover).maybeSingle()
  const previous = await existing()
  if (previous.error) return { success: false, error: 'No se pudo comprobar la publicación.' }
  if (previous.data) return { success: true }

  if (input.source === 'family') {
    const { data: guardian } = await supabase.from('guardians').select('id').eq('user_id', user.id).maybeSingle()
    if (!guardian) return { success: false, error: 'Revisa tu cuenta de tutor.' }
    const { data: link } = await supabase.from('child_guardians').select('child_id')
      .eq('guardian_id', guardian.id).eq('child_id', input.child_id).maybeSingle()
    if (!link) return { success: false, error: 'Solo puedes publicar logros de tus jugadores vinculados.' }
    const { data: consent } = await supabase.from('signatures').select('consent_options')
      .eq('guardian_id', guardian.id).eq('child_id', input.child_id).eq('document_type', 'Autorización de imagen y vídeo')
      .order('signed_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
    if (consent?.consent_options?.portal_internal !== true) {
      return { success: false, error: 'Revisa el permiso de imagen del jugador.' }
    }
  }

  const images: Buffer[] = []
  try {
    for (const file of files) {
      if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024) throw Error()
      const photo = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
      const { format } = await photo.metadata()
      if (!format || !['jpeg','png','webp'].includes(format)) throw Error()
      images.push(await photo.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 }).toBuffer())
    }
  } catch {
    return { success: false, error: 'No se pudo leer una de las fotos. Revisa los archivos.' }
  }

  const bucket = supabase.storage.from('community-wall')
  const uploaded: string[] = []
  try {
    for (const [index, path] of paths.entries()) {
      const { error } = await bucket.upload(path, images[index], { contentType: 'image/webp', upsert: false })
      if (error) throw error
      uploaded.push(path)
    }
    const { error } = await supabase.from('community_posts').insert({
      id: input.id, body: input.body, author_user_id: user.id,
      child_id: input.source === 'family' ? input.child_id : null,
      visibility: input.source === 'family' ? input.visibility : 'community',
      media_type: 'image', media_path: cover, photo_count: files.length,
      status: 'published', published_at: new Date().toISOString(),
    })
    if (error) throw error
  } catch {
    const check = await existing()
    if (check.data) return { success: true }
    if (!check.error && uploaded.length) await bucket.remove(uploaded)
    return { success: false, error: 'No se pudo confirmar la publicación. Vuelve a intentarlo.' }
  }
  revalidatePath('/portal/muro')
  revalidatePath('/admin/muro')
  revalidatePath('/equipo/campus/muro')
  return { success: true }
}
