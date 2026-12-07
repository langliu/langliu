import type { JSONContent } from '@tiptap/core'

import { isCodeFenceClose, parseCodeFenceOpen, sanitizeCodeLanguage } from './novel-code'
import { formatNovelImageMarkdown, parseNovelImageLine } from './novel-image'

function makeParagraph(text: string): JSONContent {
  return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }
}

function makeCodeBlock(code: string, language: string): JSONContent {
  return {
    type: 'codeBlock',
    attrs: { language: language || null },
    ...(code ? { content: [{ type: 'text', text: code }] } : {}),
  }
}

function serializeCodeBlock(code: string, language?: string | null): string {
  let maxBackticks = 0
  for (const match of code.matchAll(/`+/g)) {
    if (match[0].length > maxBackticks) {
      maxBackticks = match[0].length
    }
  }
  const fence = '`'.repeat(Math.max(3, maxBackticks + 1))
  const lang = sanitizeCodeLanguage(language)
  return code ? `${fence}${lang}\n${code}\n${fence}` : `${fence}${lang}\n${fence}`
}

function extractInlineText(nodes: JSONContent[] | undefined): string {
  if (!nodes || nodes.length === 0) {
    return ''
  }
  let text = ''
  for (const node of nodes) {
    if (node.type === 'text' && typeof node.text === 'string') {
      text += node.text
    } else if (node.type === 'hardBreak') {
      text += '\n'
    } else if (node.content) {
      text += extractInlineText(node.content)
    }
  }
  return text
}

/**
 * 将章节正文纯文本转为 Tiptap 文档 JSON，无损保留段落、空行、插图和代码块。
 */
export function chapterContentToDoc(raw: string): JSONContent {
  if (!raw) {
    return { type: 'doc', content: [{ type: 'paragraph' }] }
  }

  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  const nodes: JSONContent[] = []

  let fence: { char: '`' | '~'; length: number; language: string } | null = null
  let codeLines: string[] = []

  for (const line of lines) {
    if (fence) {
      if (isCodeFenceClose(line, fence.char, fence.length)) {
        nodes.push(makeCodeBlock(codeLines.join('\n'), fence.language))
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

    const image = parseNovelImageLine(line)
    if (image) {
      nodes.push({
        type: 'image',
        attrs: {
          src: image.src,
          alt: image.alt,
        },
      })
    } else {
      nodes.push(makeParagraph(line))
    }
  }

  if (fence) {
    nodes.push(makeCodeBlock(codeLines.join('\n'), fence.language))
  }

  return {
    type: 'doc',
    content: nodes.length > 0 ? nodes : [{ type: 'paragraph' }],
  }
}

/**
 * 将 Tiptap 文档 JSON 序列化回章节正文格式（段落换行 + 整行图片 Markdown + 代码围栏）。
 */
export function docToChapterContent(doc: JSONContent): string {
  const blocks = doc.content ?? []
  if (blocks.length === 0) {
    return ''
  }

  const parts: string[] = []
  for (const block of blocks) {
    if (block.type === 'image') {
      const src = typeof block.attrs?.src === 'string' ? block.attrs.src : ''
      const alt = typeof block.attrs?.alt === 'string' ? block.attrs.alt : ''
      if (src) {
        parts.push(formatNovelImageMarkdown(src, alt))
      }
      continue
    }

    if (block.type === 'codeBlock') {
      const language = typeof block.attrs?.language === 'string' ? block.attrs.language : ''
      const code = extractInlineText(block.content)
      parts.push(serializeCodeBlock(code, language))
      continue
    }

    parts.push(extractInlineText(block.content))
  }

  return parts.join('\n')
}

/**
 * 判断粘贴的纯文本里是否包含插图 Markdown 行或代码围栏，用于可视化编辑器自动转为对应块节点。
 */
export function hasStructuredChapterSyntax(text: string): boolean {
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (parseNovelImageLine(line) || parseCodeFenceOpen(line)) {
      return true
    }
  }
  return false
}
