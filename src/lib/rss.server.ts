import { rssArticle, rssFeed } from '@schema'
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'

import type { createDb } from './db'
import { decodeFeedXml, parseFeed, type ParsedArticle, type ParsedFeed } from './rss-parse'
import { sanitizeArticleContent } from './rss-sanitize'

const FEED_FETCH_TIMEOUT_MS = 15_000
const FEED_MAX_BYTES = 2 * 1024 * 1024
const FEED_MAX_REDIRECTS = 5
// D1 单条 SQL 最多 100 个绑定参数；rss_article 每行 9 列，每批最多 10 行（90 个参数）
const ARTICLE_INSERT_CHUNK_SIZE = 10
// 增量查重 IN (...) 每批最多 50 个 guid（加 feed_id 共 51 个参数，远低于 100 上限）
const GUID_LOOKUP_CHUNK_SIZE = 50
// Cloudflare Workers 单次请求最多 6 个并发外链连接，留出余量
const SYNC_CONCURRENCY = 4

export type RssDb = ReturnType<typeof createDb>

export type SyncFeedsResult = {
  imported: number
  failed: number
  total: number
}

class FeedSizeError extends Error {}

/** 与 Drizzle SQLite integer(mode: 'timestamp') 对齐到整秒，便于精确比对 */
function nowSeconds(): Date {
  return new Date(Math.floor(Date.now() / 1000) * 1000)
}

function chunkArray<T>(items: T[], size: number): T[][] {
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

function parseFeedUrl(url: string, base?: URL): URL {
  let parsed: URL
  try {
    parsed = base ? new URL(url, base) : new URL(url)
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

function fallbackTitle(url: string): string {
  return parseFeedUrl(url).hostname.replace(/^www\./, '')
}

async function readResponseWithinLimit(response: Response, limit: number): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel()
    throw new FeedSizeError('订阅源内容超过 2MB，暂不支持')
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
        throw new FeedSizeError('订阅源内容超过 2MB，暂不支持')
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

async function fetchParsedFeed(url: string): Promise<ParsedFeed> {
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
      current = parseFeedUrl(location, current)
      continue
    }
    break
  }

  if (!response || !response.ok) {
    await response?.body?.cancel()
    throw new Error(`订阅源返回了 ${response?.status ?? '异常'}，无法读取`)
  }

  let buffer: ArrayBuffer
  try {
    buffer = await readResponseWithinLimit(response, FEED_MAX_BYTES)
  } catch (error) {
    if (error instanceof FeedSizeError) throw error
    throw new Error('无法连接到订阅源，请检查地址或稍后再试')
  }
  return parseFeed(decodeFeedXml(buffer))
}

function buildArticleRows(
  feedId: string,
  articles: ParsedArticle[],
  fallbackBase: string,
  now: Date,
) {
  return articles.map((article) => ({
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

async function loadExistingArticleState(
  db: RssDb,
  feedId: string,
  guids: string[],
): Promise<Map<string, boolean>> {
  const queries = chunkArray(guids, GUID_LOOKUP_CHUNK_SIZE).map((chunk) =>
    db
      .select({
        guid: rssArticle.guid,
        hasContent: sql<number>`${rssArticle.content} is not null`,
      })
      .from(rssArticle)
      .where(and(eq(rssArticle.feedId, feedId), inArray(rssArticle.guid, chunk))),
  )
  const results =
    queries.length === 1
      ? [await queries[0]]
      : await db.batch(queries as [(typeof queries)[0], ...typeof queries])
  const existing = new Map<string, boolean>()
  for (const row of results.flat()) {
    existing.set(row.guid, Boolean(row.hasContent))
  }
  return existing
}

/** 增量同步已解析的订阅源：跳过已入库且已有正文的文章，避免重复清洗 HTML 与冗余写入 */
async function syncFeedWithParsed(
  db: RssDb,
  feedId: string,
  url: string,
  parsed: ParsedFeed,
): Promise<number> {
  const now = nowSeconds()
  const updateFeed = db.update(rssFeed).set({ lastFetchedAt: now }).where(eq(rssFeed.id, feedId))
  if (parsed.articles.length === 0) {
    await updateFeed
    return 0
  }

  const existingByGuid = await loadExistingArticleState(
    db,
    feedId,
    parsed.articles.map((article) => article.guid),
  )
  const toWrite = parsed.articles.filter((article) => {
    const hasContent = existingByGuid.get(article.guid)
    if (hasContent === undefined) return true
    return !hasContent && article.content.trim().length > 0
  })

  if (toWrite.length === 0) {
    await updateFeed
    return 0
  }

  const fallbackBase = parsed.siteUrl || url
  const upsertStatements = chunkArray(
    buildArticleRows(feedId, toWrite, fallbackBase, now),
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
  const [, ...upsertResults] = await db.batch(statements)
  const rows = upsertResults.flat() as Array<{ createdAt: Date }>
  // now 已对齐到整秒，和 mode: 'timestamp' 回读的时间戳完全一致，可准确区分新增和补全
  return rows.filter((row) => row.createdAt.getTime() === now.getTime()).length
}

/** 创建新订阅源并一次性批量写入初始文章（分片以不超过 D1 参数上限） */
export async function createRssFeed(
  db: RssDb,
  ownerId: string,
  url: string,
): Promise<{ feedId: string; title: string; imported: number }> {
  const existing = await db
    .select({ id: rssFeed.id })
    .from(rssFeed)
    .where(and(eq(rssFeed.ownerId, ownerId), eq(rssFeed.url, url)))
  if (existing.length) throw new Error('已经订阅过这个源了')

  const parsed = await fetchParsedFeed(url)
  const now = nowSeconds()
  const feedId = crypto.randomUUID()
  const title = parsed.title || fallbackTitle(url)
  const fallbackBase = parsed.siteUrl || url

  const insertFeed = db.insert(rssFeed).values({
    id: feedId,
    ownerId,
    title,
    url,
    siteUrl: parsed.siteUrl,
    description: parsed.description,
    lastFetchedAt: now,
    createdAt: now,
  })
  const insertArticles = chunkArray(
    buildArticleRows(feedId, parsed.articles, fallbackBase, now),
    ARTICLE_INSERT_CHUNK_SIZE,
  ).map((chunk) => db.insert(rssArticle).values(chunk).onConflictDoNothing())
  const statements: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
    insertFeed,
    ...insertArticles,
  ]
  await db.batch(statements)
  return { feedId, title, imported: parsed.articles.length }
}

/** 拉取单个订阅源并增量同步文章，返回新增篇数。 */
export async function syncFeed(db: RssDb, feedId: string, url: string): Promise<number> {
  const parsed = await fetchParsedFeed(url)
  return syncFeedWithParsed(db, feedId, url, parsed)
}

/** 有限并发同步一组订阅源：相同 URL 仅拉取解析一次，单源失败不影响其余源 */
export async function syncFeeds(
  db: RssDb,
  feeds: Array<{ id: string; url: string }>,
  onError?: (feed: { id: string; url: string }, error: unknown) => void,
): Promise<SyncFeedsResult> {
  const byUrl = new Map<string, Array<{ id: string; url: string }>>()
  for (const feed of feeds) {
    const group = byUrl.get(feed.url)
    if (group) {
      group.push(feed)
    } else {
      byUrl.set(feed.url, [feed])
    }
  }
  const groups = Array.from(byUrl.entries())

  let imported = 0
  let failed = 0
  let cursor = 0

  async function worker() {
    while (cursor < groups.length) {
      const entry = groups[cursor++]
      if (!entry) break
      const [url, groupFeeds] = entry
      let parsed: ParsedFeed
      try {
        parsed = await fetchParsedFeed(url)
      } catch (error) {
        failed += groupFeeds.length
        for (const feed of groupFeeds) {
          onError?.(feed, error)
        }
        continue
      }
      for (const feed of groupFeeds) {
        try {
          imported += await syncFeedWithParsed(db, feed.id, feed.url, parsed)
        } catch (error) {
          failed++
          onError?.(feed, error)
        }
      }
    }
  }

  const workerCount = Math.min(SYNC_CONCURRENCY, groups.length)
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
