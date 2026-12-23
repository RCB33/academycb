export const maxWallPhotos = 10

export function wallPhotoPaths(cover: string, count?: number | null): string[] {
  return Array.from({ length: count ?? 1 }, (_, index) => index ? `${cover}.${index + 1}.webp` : cover)
}

export function teamWallPaths(author: string, id: string) {
  return ['webp', 'mp4', 'mov', 'webm'].map(ext => `${author}/campus/${id}.${ext}`)
}
