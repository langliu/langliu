import { rssArticle, rssFeed } from '@schema'
import { eq, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'

import type { createDb } from './db'
import { decodeFeedXml, parseFeed, type ParsedArticle, type ParsedFeed } from './rss-parse'
import { sanitizeArticleContent } from './rss-sanitize'

const FEED_FETCH_TIMEOUT_MS = 15_000
const FEED_MAX_BYTES = 2 * 1024 * 1024
const FEED_MAX_REDIRECTS = 5
// D1 单条 SQL 最多 100 个绑定参数；rss_article 每行 9 列，每批最多 10 行（90 个参数）
export const ARTICLE_INSERT_CHUNK_SIZE = 10
// Cloudflare Workers 单次请求最多 6 个并发外链连接，留出余量
const SYNC_CONCURRENCY = 4

export type RssDb = ReturnType<typeof createDb>

/** 与 Drizzle SQLite integer(mode: 'timestamp') 对齐到整秒，便于精确比对 */
export function nowSeconds(): Date {
  return new Date(Math.floor(Date.now() / 1000) * 1000)
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

function isBlockedIpv4(a: number, b: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  )
}

function isBlockedHostname(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/\.$/, '')
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }

  // IPv6（WHATWG URL 会用方括号包裹，且把 IPv4 映射地址规范化为 ::ffff:xxxx:xxxx）
  if (host.startsWith('[') && host.endsWith(']')) {
    const ip = host.slice(1, -1)
    if (ip === '::' || ip === '::1') return true
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip)
    if (mapped) {
      const hi = Number.parseInt(mapped[1], 16)
      return isBlockedIpv4(hi >> 8, hi & 0xff)
    }
    const first = Number.parseInt(ip.split(':')[0] || '0', 16)
    // fc00::/7（唯一本地地址）或 fe80::/10（链路本地）或 ff00::/8（组播）
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00
  }

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const octets = ipv4.slice(1).map(Number)
    if (octets.some((n) => n > 255)) return true
    return isBlockedIpv4(octets[0], octets[1])
  }

  return false
}

export function parseFeedUrl(url: string): URL {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('订阅地址格式不正确')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('订阅地址需要是 http(s) 链接')
  }
  if (parsed.username || parsed.password) {
    throw new Error('订阅地址不允许包含账号密码')
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('不支持订阅本地或内网地址')
  }
  return parsed
}

export function fallbackTitle(url: string): string {
  return parseFeedUrl(url).hostname.replace(/^www\./, '')
}

async function readResponseWithinLimit(response: Response, limit: number): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel()
    throw new Error('订阅源内容超过 2MB，暂不支持')
  }
  if (!response.body) {
    return new ArrayBuffer(0)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new Error('订阅源内容超过 2MB，暂不支持')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged.buffer
}

export async function fetchParsedFeed(url: string): Promise<ParsedFeed> {
  let current = parseFeedUrl(url)
  const signal = AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS)
  let response: Response | null = null

  for (let hop = 0; hop <= FEED_MAX_REDIRECTS; hop++) {
    try {
      response = await fetch(current, {
        redirect: 'manual',
        signal,
        headers: {
          accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          'user-agent': 'Mozilla/5.0 (compatible; langliu-rss/1.0)',
        },
      })
    } catch {
      throw new Error('无法连接到订阅源，请检查地址或稍后再试')
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) {
        throw new Error(`订阅源返回了 ${response.status}，无法读取`)
      }
      if (hop === FEED_MAX_REDIRECTS) {
        throw new Error('订阅源重定向次数过多，无法读取')
      }
      current = parseFeedUrl(new URL(location, current).toString())
      continue
    }
    break
  }

  if (!response || !response.ok) {
    await response?.body?.cancel()
    throw new Error(`订阅源返回了 ${response?.status ?? '异常'}，无法读取`)
  }
  const buffer = await readResponseWithinLimit(response, FEED_MAX_BYTES)
  return parseFeed(decodeFeedXml(buffer))
}

export function articleValues(feedId: string, feed: ParsedFeed, feedUrl: string, now: Date) {
  const fallbackBase = feed.siteUrl || feedUrl
  return feed.articles.map((article: ParsedArticle) => ({
    id: crypto.randomUUID(),
    feedId,
    guid: article.guid,
    title: article.title,
    url: article.url,
    summary: article.summary,
    content: sanitizeArticleContent(article.content, article.url || fallbackBase),
    publishedAt: article.publishedAt,
    createdAt: now,
  }))
}

/** 拉取订阅源并同步文章：新文章入库，已有文章更新标题/摘要/正文，返回新增篇数。 */
export async function syncFeed(db: RssDb, feedId: string, url: string): Promise<number> {
  const parsed = await fetchParsedFeed(url)
  const now = nowSeconds()
  const updateFeed = db.update(rssFeed).set({ lastFetchedAt: now }).where(eq(rssFeed.id, feedId))
  if (parsed.articles.length === 0) {
    await updateFeed
    return 0
  }

  const upsertStatements = chunkArray(
    articleValues(feedId, parsed, url, now),
    ARTICLE_INSERT_CHUNK_SIZE,
  ).map((chunk) =>
    db
      .insert(rssArticle)
      .values(chunk)
      .onConflictDoUpdate({
        target: [rssArticle.feedId, rssArticle.guid],
        set: {
          title: sql`excluded.title`,
          url: sql`excluded.url`,
          summary: sql`excluded.summary`,
          content: sql`excluded.content`,
        },
      })
      .returning({ createdAt: rssArticle.createdAt }),
  )

  const statements: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
    updateFeed,
    ...upsertStatements,
  ]
  const results = await db.batch(statements)
  const rows = results.slice(1).flat() as Array<{ createdAt: Date }>
  // now 已对齐到整秒，和 mode: 'timestamp' 回读的时间戳完全一致，可准确区分新增和更新
  return rows.filter((row) => row.createdAt.getTime() === now.getTime()).length
}

export type SyncFeedsResult = {
  imported: number
  failed: number
  total: number
}

/** 有限并发同步一组订阅源，单源失败不影响其余源 */
export async function syncFeeds(
  db: RssDb,
  feeds: Array<{ id: string; url: string }>,
  onError?: (feed: { id: string; url: string }, error: unknown) => void,
): Promise<SyncFeedsResult> {
  let imported = 0
  let failed = 0
  let cursor = 0

  async function worker() {
    while (cursor < feeds.length) {
      const feed = feeds[cursor++]
      if (!feed) break
      try {
        imported += await syncFeed(db, feed.id, feed.url)
      } catch (error) {
        failed++
        onError?.(feed, error)
      }
    }
  }

  const workerCount = Math.min(SYNC_CONCURRENCY, feeds.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  return { imported, failed, total: feeds.length }
}

/** 同步数据库内全部订阅源（供定时任务调用） */
export async function syncAllRssFeeds(
  db: RssDb,
  onError?: (feed: { id: string; url: string }, error: unknown) => void,
): Promise<SyncFeedsResult> {
  const feeds = await db.select({ id: rssFeed.id, url: rssFeed.url }).from(rssFeed)
  return syncFeeds(db, feeds, onError)
}
