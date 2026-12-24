import { maxWallVideoBytes, maxWallVideoInputBytes, videoExtension } from '@/lib/wall-video'

export type VideoProgress = (percent: number | null) => void

export async function prepareWallVideo(file: File, progress?: VideoProgress) {
  if (!file.size || !videoExtension(file) || file.size > maxWallVideoInputBytes) {
    throw Error('Selecciona un vídeo MP4, MOV o WebM de hasta 300 MB.')
  }
  if (file.size <= maxWallVideoBytes) return file
  progress?.(0)
  try {
    const { compressWallVideo } = await import('./compress-wall-video')
    return await compressWallVideo(file, value => progress?.(value))
  } catch {
    throw Error('No se pudo comprimir el vídeo en este dispositivo. Prueba con otro navegador o con un vídeo de hasta 20 MB.')
  } finally {
    progress?.(null)
  }
}
