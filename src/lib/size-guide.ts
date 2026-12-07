export const standardClothingSizes = ['XS', 'S', 'M', 'L', 'XL']

export function orderedClothingSizes(sizes: string[]) {
  // Preserve the catalogue's order for ages, numeric sizes and custom labels.
  return [...standardClothingSizes.filter(size => sizes.includes(size)), ...sizes.filter(size => !standardClothingSizes.includes(size))]
}

export const SIZE_GUIDE_MAX_BYTES = 5 * 1024 * 1024
export const SIZE_GUIDE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
}
export function validSizeGuideUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
      /^\/storage\/v1\/object\/public\/size-guides\/guides\/[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/.test(url.pathname)
  } catch { return false }
}
export function sizeGuideFileError(file: { type: string; size: number }) {
  return !Object.hasOwn(SIZE_GUIDE_TYPES, file.type) || file.size <= 0 || file.size > SIZE_GUIDE_MAX_BYTES
    ? 'Usa una imagen JPG, PNG o WebP, o un PDF, de hasta 5 MB.' : null
}
