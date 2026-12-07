import './rss-article.css'
import { X } from 'lucide-react'
import { memo, type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { parse } from 'sugar-high/core'
import * as css from 'sugar-high/lang/css'
import * as html from 'sugar-high/lang/html'
import * as javascript from 'sugar-high/lang/javascript'
import * as json from 'sugar-high/lang/json'
import * as python from 'sugar-high/lang/python'
import * as shell from 'sugar-high/lang/shell'
import * as sql from 'sugar-high/lang/sql'
import * as typescript from 'sugar-high/lang/typescript'

import { normalizeRssHtml } from '~/lib/rss-content'

const CODE_GRAMMARS = new Map<string, object>([
  ...['js', 'javascript', 'jsx', 'mjs', 'cjs'].map((name) => [name, javascript] as const),
  ...['ts', 'typescript', 'tsx', 'mts', 'cts'].map((name) => [name, typescript] as const),
  ...['py', 'python', 'python3'].map((name) => [name, python] as const),
  ...['sh', 'shell', 'bash', 'zsh'].map((name) => [name, shell] as const),
  ...['json', 'jsonc'].map((name) => [name, json] as const),
  ...['html', 'htm'].map((name) => [name, html] as const),
  ['css', css] as const,
  ['sql', sql] as const,
])

const LANG_CLASS_RE = /\b(?:language|lang)-([a-z0-9+#._-]+)\b/i

function extractCodeLanguage(pre: HTMLElement, codeEl: HTMLElement | null): string {
  const candidates = [codeEl?.className ?? '', pre.className]
  for (const cls of candidates) {
    const match = cls.match(LANG_CLASS_RE)
    if (match?.[1]) {
      return match[1].toLowerCase()
    }
  }
  return ''
}

function highlightCodeElement(codeEl: HTMLElement, language: string) {
  const grammar = CODE_GRAMMARS.get(language)
  if (!grammar) return

  const raw = codeEl.textContent ?? ''
  if (!raw.trim()) return

  try {
    const parsed = parse(raw, grammar as Parameters<typeof parse>[1]).lines
    const reconstructed = parsed
      .map((line) => line.tokens.map((token) => token.value).join(''))
      .join('\n')
    if (reconstructed !== raw) return

    const doc = codeEl.ownerDocument
    const frag = doc.createDocumentFragment()
    parsed.forEach(({ tokens }, lineIndex) => {
      if (lineIndex > 0) {
        frag.appendChild(doc.createTextNode('\n'))
      }
      for (const token of tokens) {
        if (token.type === 'space') {
          frag.appendChild(doc.createTextNode(token.value))
        } else {
          const span = doc.createElement('span')
          span.className = `sh__${token.type}`
          span.textContent = token.value
          frag.appendChild(span)
        }
      }
    })
    codeEl.replaceChildren(frag)
  } catch {
    // 语法解析异常时保持原始纯文本代码
  }
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 回退到 execCommand
    }
  }
  if (typeof document === 'undefined') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}

export type RssFontSize = 'sm' | 'md' | 'lg'

const RssHtmlBody = memo(function RssHtmlBody({
  html: contentHtml,
  containerRef,
  fontSize,
}: {
  html: string
  containerRef: RefObject<HTMLDivElement | null>
  fontSize: RssFontSize
}) {
  return (
    <div
      ref={containerRef}
      data-font-size={fontSize}
      className='rss-prose mt-6'
      // 正文已在入库前经白名单清洗，渲染前再经 DOM 排版规整
      dangerouslySetInnerHTML={{ __html: contentHtml }}
    />
  )
})

interface LightboxImage {
  src: string
  alt: string
}

export function RssArticleContent({
  html: rawHtml,
  preparedHtml,
  title,
  baseUrl,
  fontSize = 'md',
}: {
  html: string
  /** 若调用方已通过 prepareRssArticle 预规整，直接复用避免二次解析 */
  preparedHtml?: string
  title?: string
  baseUrl?: string
  fontSize?: RssFontSize
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null)

  const normalizedHtml = useMemo(
    () => preparedHtml ?? normalizeRssHtml(rawHtml, { title, baseUrl }),
    [preparedHtml, rawHtml, title, baseUrl],
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const copyTimers = new Map<HTMLButtonElement, number>()

    for (const pre of Array.from(container.querySelectorAll('pre'))) {
      if (pre.closest('.rss-code-block')) continue

      const doc = pre.ownerDocument
      let codeEl = pre.querySelector('code')
      if (!codeEl) {
        const text = pre.textContent ?? ''
        codeEl = doc.createElement('code')
        codeEl.textContent = text
        pre.replaceChildren(codeEl)
      }

      const language = extractCodeLanguage(pre, codeEl)
      if (language) {
        highlightCodeElement(codeEl, language)
      }

      const block = doc.createElement('div')
      block.className = 'rss-code-block'

      const header = doc.createElement('div')
      header.className = 'rss-code-header'

      const langLabel = doc.createElement('span')
      langLabel.className = 'rss-code-lang'
      langLabel.textContent = language || 'code'

      const copyBtn = doc.createElement('button')
      copyBtn.type = 'button'
      copyBtn.className = 'rss-code-copy'
      copyBtn.textContent = '复制'

      header.appendChild(langLabel)
      header.appendChild(copyBtn)
      pre.replaceWith(block)
      block.appendChild(header)
      block.appendChild(pre)
    }

    // 统一在容器上委托点击，避免 Effect 重复执行（如开发态 StrictMode）导致复制按钮失活
    const onContainerClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !container.contains(target)) return

      const copyBtn = target.closest<HTMLButtonElement>('button.rss-code-copy')
      if (copyBtn && container.contains(copyBtn)) {
        const block = copyBtn.closest('.rss-code-block')
        const codeNode = block?.querySelector('pre code') ?? block?.querySelector('pre')
        const codeText = (codeNode?.textContent ?? '').replace(/\n$/, '')
        void copyText(codeText).then((ok) => {
          if (!ok || !copyBtn.isConnected) return
          const prevTimer = copyTimers.get(copyBtn)
          if (prevTimer !== undefined) {
            window.clearTimeout(prevTimer)
          }
          copyBtn.dataset.copied = 'true'
          copyBtn.textContent = '已复制'
          const timer = window.setTimeout(() => {
            copyTimers.delete(copyBtn)
            if (!copyBtn.isConnected) return
            delete copyBtn.dataset.copied
            copyBtn.textContent = '复制'
          }, 1800)
          copyTimers.set(copyBtn, timer)
        })
        return
      }

      if (!(target instanceof HTMLImageElement)) return
      if (target.dataset.inline === 'true') return
      if (target.closest('a')) return
      const src = target.currentSrc || target.src
      if (!src) return
      setLightbox({ src, alt: target.alt || '' })
    }
    container.addEventListener('click', onContainerClick)

    return () => {
      container.removeEventListener('click', onContainerClick)
      for (const timer of copyTimers.values()) {
        window.clearTimeout(timer)
      }
      copyTimers.clear()
    }
  }, [normalizedHtml])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!lightbox) {
      if (dialog.open) {
        dialog.close()
      }
      return
    }
    if (!dialog.open) {
      dialog.showModal()
    }
    // 兼容不支持 closedby='any' 的浏览器（如 Safari）：点击遮罩空白处关闭
    if ('closedBy' in HTMLDialogElement.prototype) return
    const onDialogClick = (event: MouseEvent) => {
      if (event.target === dialog) {
        dialog.close()
      }
    }
    dialog.addEventListener('click', onDialogClick)
    return () => dialog.removeEventListener('click', onDialogClick)
  }, [lightbox])

  return (
    <>
      <RssHtmlBody html={normalizedHtml} containerRef={containerRef} fontSize={fontSize} />

      <dialog
        ref={dialogRef}
        aria-label={lightbox?.alt || '查看大图'}
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => setLightbox(null)}
        className='rss-lightbox fixed inset-0 m-auto max-h-none max-w-none overflow-visible border-0 bg-transparent p-4 outline-none open:flex open:size-full open:items-center open:justify-center md:p-8'
      >
        {lightbox ? (
          <>
            <button
              type='button'
              aria-label='关闭'
              onClick={() => dialogRef.current?.close()}
              className='fixed top-4 right-4 flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white/90 transition-colors hover:bg-black/80 hover:text-white'
            >
              <X className='size-4' />
            </button>
            <figure className='flex max-h-full max-w-full flex-col items-center'>
              <img
                src={lightbox.src}
                alt={lightbox.alt}
                referrerPolicy='no-referrer'
                className='max-h-[85vh] max-w-[92vw] rounded-xl border border-white/10 object-contain shadow-2xl'
              />
              {lightbox.alt ? (
                <figcaption className='mt-3 max-w-xl text-center text-xs text-white/75'>
                  {lightbox.alt}
                </figcaption>
              ) : null}
            </figure>
          </>
        ) : null}
      </dialog>
    </>
  )
}
