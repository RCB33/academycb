import { createClient } from '@/lib/supabase/client'
import { videoExtension, videoMime } from '@/lib/wall-video'
import { publishWallVideo } from '@/app/actions/wall-video'
import { prepareWallVideo, type VideoProgress } from './prepare-wall-video'
import type { WallSelection } from './wall-photo-picker'

// Upload directly to private storage. Only the small form goes through Next.
export async function uploadWallVideo(fields: FormData, { id, files }: WallSelection, progress?: VideoProgress) {
  if (files.length !== 1) return { success: false, error: 'Selecciona un solo vídeo.' }
  if (fields.get('authorized') !== 'yes' || String(fields.get('body') || '').trim().length < 2) {
    return { success: false, error: 'Revisa el texto y confirma la autorización de imagen y vídeo.' }
  }
  const supabase = createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return { success: false, error: 'Vuelve a iniciar sesión para publicar.' }
  let file: File
  try {
    file = await prepareWallVideo(files[0], progress)
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'No se pudo preparar el vídeo.' }
  }
  const extension = videoExtension(file)
  if (!extension) return { success: false, error: 'Selecciona un vídeo MP4, MOV o WebM.' }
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
