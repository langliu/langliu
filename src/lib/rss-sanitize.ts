import sanitizeHtml from 'sanitize-html'

const CONTENT_SOURCE_LIMIT = 200_000

const HIDDEN_STYLE_RE =
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all|opacity\s*:\s*0(?:\.0+)?(?=\s*(?:;|!important|$))|max-height\s*:\s*0(?:px|em|rem|%)?(?=\s*(?:;|!important|$))|font-size\s*:\s*0(?:px|em|rem|%)?(?=\s*(?:;|!important|$)))/i

const TRACKING_IMG_URL_RE =
  /(?:^|[/.?_-])(?:1x1|spacer|clear|blank|pixel|beacon)(?:\.[a-z0-9]+)?(?:[?#]|$)|feeds\.feedburner\.com\/~r\/|open\.substack\.com|\/track\/open|mailchi\.mp\/track|list-manage\.com\/track|pixel\.wp\.com|fls-na\.amazon/i

const PLACEHOLDER_DATA_IMG_RE = /^data:image\/(?:svg\+xml|gif);/i
const LANG_CLASS_RE = /\b(?:language|lang)-([a-z0-9_+#.-]+)\b/i

function resolveHttpUrl(raw: string | undefined, baseUrl?: string): string | null {
  const value = raw?.trim()
  if (!value) return null
  if (value.startsWith('#') || /^mailto:/i.test(value)) {
    return value
  }
  try {
    const resolved = baseUrl ? new URL(value, baseUrl) : new URL(value)
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.href
    }
    return null
  } catch {
    return null
  }
}

function parsePixelSize(value: string | undefined): number | null {
  if (!value) return null
  const trimmed = value.trim().replace(/px$/i, '')
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

function isHiddenByAttribs(attribs: Record<string, string>): boolean {
  if ('hidden' in attribs) return true
  if (attribs['aria-hidden'] === 'true' && !attribs.src) {
    const cls = attribs.class ?? ''
    if (/preheader|preview|spacer|hidden/i.test(cls)) return true
  }
  const style = attribs.style
  return Boolean(style && HIDDEN_STYLE_RE.test(style))
}

function isTrackingPixel(src: string, attribs: Record<string, string>): boolean {
  const width = parsePixelSize(attribs.width)
  const height = parsePixelSize(attribs.height)
  if ((width !== null && width <= 2) || (height !== null && height <= 2)) {
    return true
  }
  return TRACKING_IMG_URL_RE.test(src)
}

function isSmallInlineImage(attribs: Record<string, string>): boolean {
  const width = parsePixelSize(attribs.width)
  const height = parsePixelSize(attribs.height)
  if (width !== null && width > 2 && width <= 32 && (height === null || height <= 32)) {
    return true
  }
  if (height !== null && height > 2 && height <= 32 && (width === null || width <= 32)) {
    return true
  }
  return false
}

function isLikelyLayoutTable(attribs: Record<string, string>): boolean {
  const role = (attribs.role ?? '').trim().toLowerCase()
  if (role === 'presentation' || role === 'none') return true
  if (
    'cellpadding' in attribs ||
    'cellspacing' in attribs ||
    'bgcolor' in attribs ||
    'align' in attribs
  ) {
    return true
  }
  if (attribs.border === '0') return true
  const width = (attribs.width ?? '').trim()
  if (width === '100%') return true
  const widthPx = parsePixelSize(width)
  if (widthPx !== null && widthPx >= 480) return true
  const cls = attribs.class ?? ''
  if (/\b(?:wrapper|container|layout|email|newsletter|masthead|footer|header|body)\b/i.test(cls)) {
    return true
  }
  return false
}

function extractLangClass(attribs: Record<string, string>): string | null {
  const direct = attribs['data-language'] ?? attribs['data-lang'] ?? attribs['data-code-language']
  if (direct) {
    const cleaned = direct
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_+#.-]/g, '')
    if (cleaned) return `language-${cleaned}`
  }
  const cls = attribs.class ?? ''
  const match = LANG_CLASS_RE.exec(cls)
  if (match?.[1]) {
    const cleaned = match[1].toLowerCase()
    if (cleaned !== 'none' && cleaned !== 'plain' && cleaned !== 'text') {
      return `language-${cleaned}`
    }
  }
  return null
}

function pickImageSrc(attribs: Record<string, string>): string | undefined {
  const rawSrc = attribs.src?.trim()
  const lazy =
    attribs['data-src']?.trim() ||
    attribs['data-original']?.trim() ||
    attribs['data-lazy-src']?.trim() ||
    attribs['data-actualsrc']?.trim() ||
    attribs['data-url']?.trim()
  if (!rawSrc || PLACEHOLDER_DATA_IMG_RE.test(rawSrc)) {
    if (lazy) return lazy
    const srcset = attribs.srcset ?? attribs['data-srcset']
    if (srcset) {
      const firstCandidate = srcset.split(',')[0]?.trim().split(/\s+/)[0]
      if (firstCandidate) return firstCandidate
    }
  }
  return rawSrc || lazy
}

/**
 * 清洗订阅源里的正文 HTML：
 * - 白名单标签与属性，去除脚本/表单/隐藏预览文本/追踪像素
 * - 基于文章或站点地址补全相对链接与图片地址，支持常见懒加载图片属性
 * - 为邮件排版 table 与内联小图标打标，保留代码块语言 class 供阅读器高亮
 */
export function sanitizeArticleContent(raw: string, baseUrl?: string): string | null {
  const source = raw.trim()
  if (!source) return null
  const chars = Array.from(source)
  const clipped =
    chars.length > CONTENT_SOURCE_LIMIT ? chars.slice(0, CONTENT_SOURCE_LIMIT).join('') : source

  const sanitized = sanitizeHtml(clipped, {
    allowedTags: [
      'p',
      'br',
      'hr',
      'blockquote',
      'pre',
      'code',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'ol',
      'li',
      'dl',
      'dt',
      'dd',
      'a',
      'img',
      'figure',
      'figcaption',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'del',
      'ins',
      'mark',
      'sup',
      'sub',
      'small',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'th',
      'td',
      'caption',
      'colgroup',
      'col',
      'span',
      'div',
      'section',
      'article',
      'ruby',
      'rt',
      'rp',
      'kbd',
      'abbr',
      'cite',
      'q',
    ],
    allowedAttributes: {
      '*': ['data-rss-drop'],
      a: ['href', 'title', 'target', 'rel', 'data-rss-drop'],
      img: [
        'src',
        'alt',
        'title',
        'loading',
        'decoding',
        'referrerpolicy',
        'data-inline',
        'data-rss-drop',
      ],
      table: ['data-layout', 'data-rss-drop'],
      th: ['colspan', 'rowspan', 'scope', 'data-rss-drop'],
      td: ['colspan', 'rowspan', 'data-rss-drop'],
      col: ['span', 'data-rss-drop'],
      code: ['class', 'data-rss-drop'],
      pre: ['class', 'data-rss-drop'],
      q: ['cite', 'data-rss-drop'],
      abbr: ['title', 'data-rss-drop'],
    },
    allowedClasses: {
      code: [/^language-[a-z0-9_+#.-]+$/i],
      pre: [/^language-[a-z0-9_+#.-]+$/i],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      '*': (tagName, attribs) => {
        if (isHiddenByAttribs(attribs)) {
          return { tagName, attribs: { 'data-rss-drop': '1' } }
        }
        if ('data-rss-drop' in attribs) {
          const { 'data-rss-drop': _ignored, ...rest } = attribs
          return { tagName, attribs: rest }
        }
        return { tagName, attribs }
      },
      a: (tagName, attribs) => {
        if (isHiddenByAttribs(attribs)) {
          return { tagName, attribs: { 'data-rss-drop': '1' } }
        }
        const href = resolveHttpUrl(attribs.href, baseUrl)
        if (!href) {
          return { tagName: 'span', attribs: {} }
        }
        const next: Record<string, string> = { href }
        if (/^https?:\/\//i.test(href)) {
          next.target = '_blank'
          next.rel = 'noopener noreferrer'
        }
        if (attribs.title) next.title = attribs.title
        return { tagName, attribs: next }
      },
      img: (tagName, attribs) => {
        if (isHiddenByAttribs(attribs)) {
          return { tagName, attribs: { 'data-rss-drop': '1' } }
        }
        const candidate = pickImageSrc(attribs)
        const src = resolveHttpUrl(candidate, baseUrl)
        if (!src || !/^https?:\/\//i.test(src) || isTrackingPixel(src, attribs)) {
          return { tagName, attribs: { 'data-rss-drop': '1' } }
        }
        const next: Record<string, string> = {
          src,
          loading: 'lazy',
          decoding: 'async',
          referrerpolicy: 'no-referrer',
        }
        if (attribs.alt) next.alt = attribs.alt
        if (attribs.title) next.title = attribs.title
        if (isSmallInlineImage(attribs)) {
          next['data-inline'] = 'true'
        }
        return { tagName, attribs: next }
      },
      table: (tagName, attribs) => {
        const next: Record<string, string> = {}
        if (isHiddenByAttribs(attribs)) {
          next['data-rss-drop'] = '1'
        } else if (isLikelyLayoutTable(attribs)) {
          next['data-layout'] = 'true'
        }
        return { tagName, attribs: next }
      },
      code: (tagName, attribs) => {
        const next: Record<string, string> = {}
        if (isHiddenByAttribs(attribs)) {
          next['data-rss-drop'] = '1'
        } else {
          const langClass = extractLangClass(attribs)
          if (langClass) next.class = langClass
        }
        return { tagName, attribs: next }
      },
      pre: (tagName, attribs) => {
        const next: Record<string, string> = {}
        if (isHiddenByAttribs(attribs)) {
          next['data-rss-drop'] = '1'
        } else {
          const langClass = extractLangClass(attribs)
          if (langClass) next.class = langClass
        }
        return { tagName, attribs: next }
      },
    },
    exclusiveFilter: (frame) => {
      if (frame.attribs['data-rss-drop'] === '1') {
        return true
      }
      if (frame.tag === 'img' && !frame.attribs.src) {
        return true
      }
      return false
    },
    nonTextTags: [
      'script',
      'style',
      'head',
      'title',
      'meta',
      'link',
      'template',
      'svg',
      'textarea',
      'audio',
      'video',
      'source',
      'iframe',
      'object',
      'embed',
      'form',
      'button',
      'input',
      'select',
      'nav',
      'aside',
    ],
  })

  return sanitized.trim() || null
}
