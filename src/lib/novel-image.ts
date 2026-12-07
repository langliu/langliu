export const NOVEL_IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const NOVEL_IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif'
export const EPUB_IMAGE_SCHEME = 'epub-img:'

const NOVEL_IMAGE_KEY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp|gif|avif)$/i

const COVER_KEY_RE = /^[a-z0-9-]+\.(png|jpg|webp|gif)$/i

const NOVEL_IMAGE_CONTENT_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
} as const

export type NovelImageExt = keyof typeof NOVEL_IMAGE_CONTENT_TYPES

/**
 * 整行 Markdown 图片语法：`![可选说明](图片地址)`
 * 仅允许不含换行与右括号的 URL，避免误伤普通正文。
 */
const IMAGE_LINE_RE = /^!\[([^\]\r\n]*)\]\(([^\s)\r\n]+)\)$/

/** 从正文中剥离图片 Markdown（用于字数统计等），支持站内插图、封面、EPUB 占位符及 http(s) 图片。 */
const IMAGE_TOKEN_RE =
  /!\[[^\]\r\n]*\]\((?:\/novel-images\/[^\s)\r\n]+|\/covers\/[^\s)\r\n]+|epub-img:[a-z0-9-]+|https?:\/\/[^\s)\r\n]+)\)/gi

const EPUB_PLACEHOLDER_RE = /!\[([^\]\r\n]*)\]\(epub-img:([a-z0-9-]+)\)/g

export function novelImageMimeForExt(ext: NovelImageExt): string {
  return NOVEL_IMAGE_CONTENT_TYPES[ext]
}

export function novelImageContentType(key: string): string | undefined {
  const ext = NOVEL_IMAGE_KEY_RE.exec(key)?.[1]?.toLowerCase() as NovelImageExt | undefined
  return ext ? NOVEL_IMAGE_CONTENT_TYPES[ext] : undefined
}

export function novelImageObjectKey(key: string): string {
  return `novel-images/${key}`
}

export function isValidCoverKey(key: string): boolean {
  return COVER_KEY_RE.test(key)
}

export function isValidCoverUrl(value: string): boolean {
  if (value.startsWith('/covers/') && isValidCoverKey(value.slice('/covers/'.length))) {
    return true
  }
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isNovelImageUrl(src: string): boolean {
  const prefix = '/novel-images/'
  return src.startsWith(prefix) && Boolean(novelImageContentType(src.slice(prefix.length)))
}

export function isAllowedRenderImageSrc(src: string): boolean {
  return isNovelImageUrl(src) || isValidCoverUrl(src)
}

export function novelImageExtensionFromBytes(bytes: Uint8Array): NovelImageExt | null {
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

export async function novelImageExtension(file: Blob): Promise<NovelImageExt | null> {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  return novelImageExtensionFromBytes(bytes)
}

export function sanitizeImageAlt(alt: string | null | undefined): string {
  if (!alt) {
    return ''
  }
  return alt
    .replace(/[\r\n]+/g, ' ')
    .replace(/[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

export function formatNovelImageMarkdown(src: string, alt?: string): string {
  return `![${sanitizeImageAlt(alt)}](${src})`
}

export function parseNovelImageLine(line: string): { alt: string; src: string } | null {
  const match = IMAGE_LINE_RE.exec(line.trim())
  if (!match) {
    return null
  }
  const alt = match[1] ?? ''
  const src = match[2] ?? ''
  if (!isAllowedRenderImageSrc(src)) {
    return null
  }
  return { alt, src }
}

function isEpubPlaceholderLine(line: string): boolean {
  const match = IMAGE_LINE_RE.exec(line.trim())
  return Boolean(match && match[2]?.startsWith(EPUB_IMAGE_SCHEME))
}

export function extractEpubImageIds(content: string): string[] {
  const ids = new Set<string>()
  for (const match of content.matchAll(EPUB_PLACEHOLDER_RE)) {
    const id = match[2]
    if (id) {
      ids.add(id)
    }
  }
  return Array.from(ids)
}

export function countNovelImages(content: string): number {
  let total = 0
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      continue
    }
    if (parseNovelImageLine(line) || isEpubPlaceholderLine(line)) {
      total++
    }
  }
  return total
}

export function replaceEpubImageUrls(content: string, urlById: Map<string, string>): string {
  const lines: string[] = []
  for (const rawLine of content.split('\n')) {
    const trimmed = rawLine.trim()
    const lineMatch = IMAGE_LINE_RE.exec(trimmed)
    if (lineMatch && lineMatch[2]?.startsWith(EPUB_IMAGE_SCHEME)) {
      const id = lineMatch[2].slice(EPUB_IMAGE_SCHEME.length)
      const url = urlById.get(id)
      if (url) {
        lines.push(formatNovelImageMarkdown(url, lineMatch[1]))
      }
      continue
    }
    lines.push(
      rawLine.replace(EPUB_PLACEHOLDER_RE, (_, alt: string, id: string) => {
        const url = urlById.get(id)
        return url ? formatNovelImageMarkdown(url, alt) : ''
      }),
    )
  }
  return lines.join('\n').trim()
}

export function stripNovelImageMarkdown(text: string): string {
  return text.replace(IMAGE_TOKEN_RE, '')
}
