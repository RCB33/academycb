import { createClient } from '@/lib/supabase/client'
import { videoExtension, videoMime, maxWallVideoBytes } from '@/lib/wall-video'
import { publishWallVideo } from '@/app/actions/wall-video'
import type { WallSelection } from './wall-photo-picker'

// Upload directly to private storage. Only the small form goes through Next.
export async function uploadWallVideo(fields: FormData, { id, files }: WallSelection) {
  const file = files[0]
  const extension = file && videoExtension(file)
  if (files.length !== 1 || !extension || !file.size || file.size > maxWallVideoBytes) {
    return { success: false, error: 'Selecciona un vídeo MP4, MOV o WebM de hasta 20 MB.' }
  }
  if (fields.get('authorized') !== 'yes' || String(fields.get('body') || '').trim().length < 2) {
    return { success: false, error: 'Revisa el texto y confirma la autorización de imagen y vídeo.' }
  }
  const supabase = createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return { success: false, error: 'Vuelve a iniciar sesión para publicar.' }
  const path = user.id + (fields.get('source') === 'campus' ? '/campus/' : '/') + id + '.' + extension
  const { error } = await supabase.storage.from('community-wall').upload(path, file, {
    contentType: videoMime[extension], upsert: false,
  })
  // A retry after losing the response reuses the same selection and object.
  if (error && !('statusCode' in error && String(error.statusCode) === '409') &&
      !/already exists|duplicate/i.test(error.message)) {
    return { success: false, error: 'No se pudo subir el vídeo. Comprueba la conexión e inténtalo de nuevo.' }
  }
  fields.set('id', id)
  fields.set('extension', extension)
  return publishWallVideo(fields)
}
