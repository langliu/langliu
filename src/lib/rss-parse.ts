import { XMLParser } from 'fast-xml-parser'

export type ParsedArticle = {
  guid: string
  title: string
  url: string
  summary: string
  content: string
  publishedAt: Date | null
}

export type ParsedFeed = {
  title: string
  siteUrl: string
  description: string
  articles: ParsedArticle[]
}

const TITLE_LIMIT = 200
const SUMMARY_LIMIT = 300
const MAX_ARTICLES = 100

// RSS 2.0 / Atom / RSS 1.0(RDF) 共用一个解析器；属性放进 @_ 前缀的键，命名空间前缀去掉
const xmlParser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
})

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

/** 节点的文本内容：字符串、数组首项或 {#text: string} */
function textOf(value: unknown): string {
  const node: unknown = Array.isArray(value) ? value[0] : value
  if (typeof node === 'string') return node
  const record = asRecord(node)
  return typeof record?.['#text'] === 'string' ? record['#text'] : ''
}

const htmlEntities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  zwnj: '',
  zwj: '',
  shy: '',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  laquo: '«',
  raquo: '»',
}

const INVISIBLE_CHARS_RE = /(?:\u200b|\u200c|\u200d|\ufeff|\u034f|\u00ad|\u2800)+/g

function decodeEntities(text: string): string {
  return text.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (raw, code: string) => {
    if (code.startsWith('#')) {
      const value = /^#[xX]/.test(code)
        ? Number.parseInt(code.slice(2), 16)
        : Number.parseInt(code.slice(1), 10)
      return Number.isSafeInteger(value) && value > 0 ? String.fromCodePoint(value) : raw
    }
    return htmlEntities[code.toLowerCase()] ?? raw
  })
}

/** 去掉 HTML 标签、隐藏预览块和残留实体，压成单行纯文本（用于标题和摘要） */
export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|head|title|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function truncate(text: string, max: number): string {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text
}

/** Atom 的 link 是 {rel, href} 节点；优先 alternate / 无 rel 的那个 */
function pickLink(value: unknown): string {
  for (const node of asArray(value)) {
    if (typeof node === 'string' && node.trim()) return node.trim()
    const record = asRecord(node)
    const href = typeof record?.['@_href'] === 'string' ? record['@_href'].trim() : ''
    const rel = typeof record?.['@_rel'] === 'string' ? record['@_rel'] : ''
    if (href && (rel === 'alternate' || rel === '')) return href
  }
  for (const node of asArray(value)) {
    const href = asRecord(node)?.['@_href']
    if (typeof href === 'string' && href.trim()) return href.trim()
  }
  return ''
}

/** RSS 2.0 频道的 link 一般是纯文本，但也可能混入 atom:link(self) 节点 */
function rssChannelLink(value: unknown): string {
  for (const node of asArray(value)) {
    if (typeof node === 'string' && node.trim()) return node.trim()
  }
  return ''
}

function parseDate(raw: string): Date | null {
  if (!raw) return null
  const time = Date.parse(raw)
  if (!Number.isFinite(time)) return null
  // 明显来自未来的时间是源数据错误，不如没有时间
  if (time > Date.now() + 24 * 60 * 60 * 1000) return null
  return new Date(time)
}

function toArticle(
  guid: string,
  rawTitle: string,
  url: string,
  rawSummary: string,
  rawDate: string,
  rawContent: string,
): ParsedArticle | null {
  const key = guid || url
  if (!key) return null
  return {
    guid: key,
    title: truncate(stripHtml(rawTitle) || url || key, TITLE_LIMIT),
    url,
    summary: truncate(stripHtml(rawSummary), SUMMARY_LIMIT),
    // 正文保留原始 HTML，入库前再统一清洗，这里只截长度
    content: rawContent,
    publishedAt: parseDate(rawDate),
  }
}

function rssArticles(items: unknown[]): ParsedArticle[] {
  return items
    .map((item) => {
      const record = asRecord(item)
      if (!record) return null
      const link = textOf(record.link)
      return toArticle(
        textOf(record.guid),
        textOf(record.title),
        link,
        textOf(record.description) || textOf(record.encoded) || textOf(record.content),
        textOf(record.pubDate) || textOf(record.date),
        // RSS 2.0 变体可能没有 content:encoded，全文直接放在 description 里
        textOf(record.encoded) || textOf(record.content) || textOf(record.description),
      )
    })
    .filter((article): article is ParsedArticle => article !== null)
}

function atomArticles(entries: unknown[]): ParsedArticle[] {
  return entries
    .map((entry) => {
      const record = asRecord(entry)
      if (!record) return null
      const link = pickLink(record.link)
      return toArticle(
        textOf(record.id),
        textOf(record.title),
        link,
        textOf(record.summary) || textOf(record.content),
        textOf(record.published) || textOf(record.updated),
        textOf(record.content) || textOf(record.summary),
      )
    })
    .filter((article): article is ParsedArticle => article !== null)
}

/** 解析 RSS 2.0 / Atom / RSS 1.0(RDF) 格式的订阅源 XML */
export function parseFeed(xml: string): ParsedFeed {
  let doc: Record<string, unknown>
  try {
    doc = xmlParser.parse(xml) as Record<string, unknown>
  } catch {
    throw new Error('订阅源内容不是有效的 XML')
  }
  // removeNSPrefix 之后 rdf:RDF 变成 RDF（RSS 1.0），rss.channel 是 RSS 2.0，feed 是 Atom
  const rdf = asRecord(doc.RDF)
  const channel = asRecord((asRecord(doc.rss) ?? rdf)?.channel)
  const atomFeed = asRecord(doc.feed)
  if (!channel && !atomFeed) throw new Error('没有识别出 RSS 或 Atom 格式的内容')

  const rawArticles = (
    channel
      ? rssArticles(asArray(channel.item ?? rdf?.item))
      : atomArticles(asArray(atomFeed?.entry))
  ).sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))

  const seenGuids = new Set<string>()
  const articles: ParsedArticle[] = []
  for (const article of rawArticles) {
    if (seenGuids.has(article.guid)) continue
    seenGuids.add(article.guid)
    articles.push(article)
    if (articles.length >= MAX_ARTICLES) break
  }

  const title = truncate(stripHtml(textOf(channel?.title) || textOf(atomFeed?.title)), TITLE_LIMIT)
  if (!title && articles.length === 0) throw new Error('没有从订阅源里解析出任何文章')

  return {
    title,
    siteUrl: channel ? rssChannelLink(channel.link) : pickLink(atomFeed?.link),
    description: truncate(
      stripHtml(textOf(channel?.description) || textOf(atomFeed?.subtitle)),
      SUMMARY_LIMIT,
    ),
    articles,
  }
}

/**
 * 按声明编码解码订阅源内容。TextDecoder 支持 WHATWG Encoding Standard 的全部标签
 * （gb18030/big5/windows-1252…），不认识的标签回退 UTF-8。
 */
export function decodeFeedXml(buffer: ArrayBuffer): string {
  const head = new TextDecoder().decode(buffer.slice(0, 512))
  const label = /encoding=["']([^"']+)["']/i.exec(head)?.[1]?.toLowerCase() ?? 'utf-8'
  try {
    return new TextDecoder(
      label === 'gb2312' || label === 'gbk' || label === 'cp936' ? 'gb18030' : label,
    ).decode(buffer)
  } catch {
    return new TextDecoder().decode(buffer)
  }
}
