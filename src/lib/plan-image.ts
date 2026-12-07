import { novelImageExtensionFromBytes } from './novel-image'

export const planImageMaxBytes = 5 * 1024 * 1024
export const planImageAccept = 'image/png,image/jpeg,image/webp,image/gif'

const imageKey =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp|gif)$/
const contentTypes = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
} as const

export function planImageContentType(key: string) {
  const ext = imageKey.exec(key)?.[1] as keyof typeof contentTypes | undefined
  return ext ? contentTypes[ext] : undefined
}

export function isPlanImageUrl(src: unknown): src is string {
  const prefix = '/plan-images/'
  return (
    typeof src === 'string' &&
    src.startsWith(prefix) &&
    Boolean(planImageContentType(src.slice(prefix.length)))
  )
}

export function planImageObjectKey(ownerId: string, key: string) {
  return `plan-images/${encodeURIComponent(ownerId)}/${key}`
}

export async function planImageExtension(file: Blob) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const ext = novelImageExtensionFromBytes(bytes)
  return ext && ext !== 'avif' ? ext : null
}
