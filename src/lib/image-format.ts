const imageContentTypes = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
} as const

export type ImageExtension = keyof typeof imageContentTypes

export function imageMimeForExt(ext: ImageExtension): string {
  return imageContentTypes[ext]
}

export function imageExtensionFromBytes(bytes: Uint8Array): ImageExtension | null {
  const starts = (signature: number[]) =>
    bytes.length >= signature.length && signature.every((byte, index) => bytes[index] === byte)
  const ascii = (start: number, end: number) =>
    bytes.length >= end ? String.fromCharCode(...bytes.slice(start, end)) : ''

  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png'
  }
  if (starts([0xff, 0xd8, 0xff])) {
    return 'jpg'
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return 'webp'
  }
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) {
    return 'gif'
  }
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12)
    if (brand === 'avif' || brand === 'avis') {
      return 'avif'
    }
  }
  return null
}
