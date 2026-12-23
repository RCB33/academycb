'use server'

import { teamWallPaths, wallPhotoPaths } from '@/lib/wall-photos'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import sharp from 'sharp'
import { requireTeamWallAccess } from '@/lib/worker-access'

const submission = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1350),
  authorized: z.literal('yes'),
})

function refreshWall() {
  revalidatePath('/equipo/muro')
  revalidatePath('/portal/muro')
  revalidatePath('/admin/muro')
}

export async function publishCampusPhoto(form: FormData) {
  const { supabase, user } = await requireTeamWallAccess()
  const parsed = submission.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { error: 'Revisa el título y confirma las autorizaciones de imagen.' }
  const { id, title, description } = parsed.data
  const photo = form.get('photo')
  if (!(photo instanceof File) || !photo.size || photo.size > 3 * 1024 * 1024 ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
    return { error: 'Usa una foto JPG, PNG o WebP de hasta 3 MB.' }
  }

  const mediaPath = `${user.id}/campus/${id}.webp`
  const existing = () => supabase.from('community_posts').select('id')
    .eq('id', id).eq('author_user_id', user.id).eq('media_path', mediaPath).maybeSingle()
  const previous = await existing()
  if (previous.error) return { error: 'No se pudo comprobar la publicación. Vuelve a intentarlo.' }
  if (previous.data) return { success: true }

  let image: Buffer
  try {
    const source = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 40_000_000 })
    const { format } = await source.metadata()
    if (!format || !['jpeg','png','webp'].includes(format)) return { error: 'Formato de foto no compatible.' }
    image = await source.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer()
  } catch {
    return { error: 'No se pudo abrir la imagen. Prueba con otra foto.' }
  }

  const bucket = supabase.storage.from('community-wall')
  const { error: uploadError } = await bucket.upload(mediaPath, image, { contentType: 'image/webp', upsert: false })
  if (uploadError) {
    if ((await existing()).data) return { success: true }
    return { error: 'No se pudo subir la foto. Vuelve a intentarlo.' }
  }
  const { error } = await supabase.from('community_posts').insert({
    id, author_user_id: user.id, child_id: null, body: [title, description].filter(Boolean).join('\n\n'),
    media_path: mediaPath, media_type: 'image', visibility: 'community', status: 'published',
    published_at: new Date().toISOString(),
  })
  if (error) {
    const check = await existing()
    if (check.data) return { success: true }
    if (!check.error) await bucket.remove([mediaPath])
    return { error: 'No se pudo confirmar la publicación. Reintenta la foto.' }
  }
  refreshWall()
  return { success: true }
}

export async function removeCampusPhoto(id: string) {
  const { supabase, user } = await requireTeamWallAccess()
  if (!z.string().uuid().safeParse(id).success) return { error: 'Publicación no válida.' }
  const { data, error } = await supabase.from('community_posts').delete()
    .eq('id', id).eq('author_user_id', user.id).is('child_id', null).in('media_path', teamWallPaths(user.id, id))
    .eq('status', 'published').eq('visibility', 'community')
    .select('id,photo_count,media_path').maybeSingle()
  if (error) return { error: 'No se pudo eliminar la publicación. Vuelve a intentarlo.' }
  if (!data) return { error: 'Solo puedes eliminar tus propias publicaciones del muro.' }
  const { error: storageError } = await supabase.storage.from('community-wall').remove(wallPhotoPaths(data.media_path, data.photo_count))
  refreshWall()
  return { success: true, warning: storageError ? 'Publicación retirada del muro. Queda pendiente borrar el archivo privado.' : undefined }
}
