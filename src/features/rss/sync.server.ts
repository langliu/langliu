import { and, eq, inArray, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'

import { rssArticle, rssFeed } from '../../../db/schema/rss'
import type { Database } from '../../lib/db.server'
import { fetchParsedFeed } from './fetch.server'
import type { ParsedArticle, ParsedFeed } from './parse.server'
import { sanitizeArticleContent } from './sanitize.server'
import { requireOwnedFeed } from './store.server'

// D1 单条 SQL 最多 100 个绑定参数；rss_article 每行 9 列，每批最多 10 行（90 个参数）
const ARTICLE_INSERT_CHUNK_SIZE = 10
// 增量查重 IN (...) 每批最多 50 个 guid（加 feed_id 共 51 个参数，远低于 100 上限）
const GUID_LOOKUP_CHUNK_SIZE = 50
// Cloudflare Workers 单次请求最多 6 个并发外链连接，留出余量
const SYNC_CONCURRENCY = 4

type FeedRef = { id: string; url: string }
type SyncErrorHandler = (feed: FeedRef, error: unknown) => void

type SyncFeedsResult = {
  imported: number
  failed: number
  total: number
}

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
  db: Database,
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
  db: Database,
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
  db: Database,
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
  const { title } = parsed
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

/** 手动刷新按当前账号查询，订阅地址始终取自数据库。 */
export async function syncOwnedFeed(db: Database, ownerId: string, id: string) {
  const feed = await requireOwnedFeed(db, ownerId, id)
  const parsed = await fetchParsedFeed(feed.url)
  return syncFeedWithParsed(db, feed.id, feed.url, parsed)
}

export async function syncOwnedFeeds(db: Database, ownerId: string) {
  const feeds = await db
    .select({ id: rssFeed.id, url: rssFeed.url })
    .from(rssFeed)
    .where(eq(rssFeed.ownerId, ownerId))
  return syncFeeds(db, feeds)
}

/** 有限并发同步一组订阅源：相同 URL 仅拉取解析一次，单源失败不影响其余源 */
async function syncFeeds(
  db: Database,
  feeds: FeedRef[],
  onError?: SyncErrorHandler,
): Promise<SyncFeedsResult> {
  const byUrl = new Map<string, FeedRef[]>()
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
  db: Database,
  onError?: SyncErrorHandler,
): Promise<SyncFeedsResult> {
  const feeds = await db.select({ id: rssFeed.id, url: rssFeed.url }).from(rssFeed)
  return syncFeeds(db, feeds, onError)
}
