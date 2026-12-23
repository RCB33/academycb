export const videoMime = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' } as const
export type VideoExtension = keyof typeof videoMime
export const maxWallVideoBytes = 20 * 1024 * 1024

export function isVideo(file: File) {
  return file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name)
}

export function videoExtension(file: File) {
  return (Object.keys(videoMime) as VideoExtension[]).find(ext =>
    file.type === videoMime[ext] || ((!file.type || file.type === 'application/octet-stream') && file.name.toLowerCase().endsWith('.' + ext)))
}
