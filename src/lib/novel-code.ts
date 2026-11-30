import { parseNovelImageLine } from './novel-image'

export type NovelBlock =
  | { kind: 'text'; text: string }
  | { kind: 'image'; src: string; alt: string }
  | { kind: 'code'; language: string; code: string }

const INVISIBLE_CHARS = /[\u200b-\u200d\ufeff]+/g
const FENCE_OPEN_RE = /^(`{3,}|~{3,})[ \t]*([a-zA-Z0-9_+#.-]*)[ \t]*$/

/** 规范化代码块文本：保留换行与相对缩进，去掉外层公共缩进与首尾空行。 */
export function normalizeCodeText(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(INVISIBLE_CHARS, '')
    .split('\n')
    .map((line) => line.replace(/\t/g, '    ').replace(/[ ]+$/g, ''))

  while (lines.length > 0 && lines[0] === '') {
    lines.shift()
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop()
  }
  if (lines.length === 0) {
    return ''
  }

  let minIndent = Infinity
  for (const line of lines) {
    if (line === '') {
      continue
    }
    const indent = line.length - line.trimStart().length
    if (indent < minIndent) {
      minIndent = indent
    }
  }
  if (Number.isFinite(minIndent) && minIndent > 0) {
    return lines.map((line) => (line === '' ? '' : line.slice(minIndent))).join('\n')
  }
  return lines.join('\n')
}

export function sanitizeCodeLanguage(language: string | null | undefined): string {
  if (!language) {
    return ''
  }
  return language
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_+#.-]/g, '')
    .slice(0, 32)
}

/** 用足够长的反引号围栏包裹代码块，避免代码内容里自带 ``` 时冲突。 */
export function formatCodeFence(code: string, language?: string): string {
  const normalized = normalizeCodeText(code)
  if (!normalized) {
    return ''
  }
  let maxBackticks = 0
  for (const match of normalized.matchAll(/`+/g)) {
    if (match[0].length > maxBackticks) {
      maxBackticks = match[0].length
    }
  }
  const fence = '`'.repeat(Math.max(3, maxBackticks + 1))
  const lang = sanitizeCodeLanguage(language)
  return `${fence}${lang}\n${normalized}\n${fence}`
}

export function parseCodeFenceOpen(
  line: string,
): { char: '`' | '~'; length: number; language: string } | null {
  const match = FENCE_OPEN_RE.exec(line.trim())
  if (!match?.[1]) {
    return null
  }
  const marker = match[1]
  const char = marker[0] === '~' ? '~' : '`'
  return {
    char,
    length: marker.length,
    language: sanitizeCodeLanguage(match[2]),
  }
}

export function isCodeFenceClose(line: string, char: '`' | '~', minLength: number): boolean {
  const trimmed = line.trim()
  if (trimmed.length < minLength) {
    return false
  }
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] !== char) {
      return false
    }
  }
  return true
}

/**
 * 将章节正文解析为段落、插图与代码块。
 * 围栏代码块内的缩进与空行原样保留，普通正文则清洗多余段首空格与空行。
 */
export function splitNovelBlocks(raw: string): NovelBlock[] {
  if (!raw.trim()) {
    return []
  }
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  const blocks: NovelBlock[] = []

  let fence: { char: '`' | '~'; length: number; language: string } | null = null
  let codeLines: string[] = []

  for (const line of lines) {
    if (fence) {
      if (isCodeFenceClose(line, fence.char, fence.length)) {
        blocks.push({
          kind: 'code',
          language: fence.language,
          code: codeLines.join('\n'),
        })
        fence = null
        codeLines = []
      } else {
        codeLines.push(line)
      }
      continue
    }

    const opened = parseCodeFenceOpen(line)
    if (opened) {
      fence = opened
      codeLines = []
      continue
    }

    const cleaned = line.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')
    if (!cleaned) {
      continue
    }
    const image = parseNovelImageLine(cleaned)
    if (image) {
      blocks.push({ kind: 'image', src: image.src, alt: image.alt })
    } else {
      blocks.push({ kind: 'text', text: cleaned })
    }
  }

  // 未闭合的围栏同样按代码块输出，避免吞掉正文尾部内容
  if (fence && codeLines.length > 0) {
    blocks.push({
      kind: 'code',
      language: fence.language,
      code: codeLines.join('\n'),
    })
  }

  return blocks
}
