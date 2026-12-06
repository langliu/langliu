import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { z } from 'zod'

import { decodeFeedXml, parseFeed, type ParsedArticle, type ParsedFeed } from './rss-parse'
import { sanitizeArticleContent } from './rss-sanitize'
import { rssArticle, rssFeed } from './schema'

const rssAccess = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const [{ getRequestHeaders }, { getAuth }, { getDb }] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('./auth'),
    import('./db'),
  ])
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() })
  if (!session) throw new Error('请先登录')
  return next({ context: { ownerId: session.user.id, db: getDb() } })
})

const FEED_FETCH_TIMEOUT_MS = 15_000
const FEED_MAX_BYTES = 2 * 1024 * 1024
const LIST_LIMIT = 300
// D1 单条 SQL 最多 100 个绑定参数；rss_article 每行 9 列，每批最多 10 行（90 个参数）
const ARTICLE_INSERT_CHUNK_SIZE = 10

const feedUrlSchema = z
  .string()
  .trim()
  .min(1, '请填写订阅地址')
  .max(2048, '订阅地址过长')
  .refine((value) => /^https?:\/\//i.test(value), '订阅地址需要以 http(s):// 开头')

export type RssFeedSummary = {
  id: string
  title: string
  url: string
  siteUrl: string
  description: string
  lastFetchedAt: Date | null
  articleCount: number
}

export type RssArticleSummary = {
  id: string
  feedId: string
  feedTitle: string
  title: string
  url: string
  summary: string
  publishedAt: Date | null
}

export type RssArticleDetail = RssArticleSummary & {
  content: string | null
}

type RssDb = ReturnType<typeof import('./db').getDb>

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

function fallbackTitle(url: string): string {
  return parseFeedUrl(url).hostname.replace(/^www\./, '')
}

function parseFeedUrl(url: string): URL {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('订阅地址格式不正确')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('订阅地址需要是 http(s) 链接')
  }
  return parsed
}

async function fetchParsedFeed(url: string): Promise<ParsedFeed> {
  const target = parseFeedUrl(url)
  let response: Response
  try {
    response = await fetch(target, {
      redirect: 'follow',
      signal: AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS),
      headers: {
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
        'user-agent': 'Mozilla/5.0 (compatible; langliu-rss/1.0)',
      },
    })
  } catch {
    throw new Error('无法连接到订阅源，请检查地址或稍后再试')
  }
  if (!response.ok) throw new Error(`订阅源返回了 ${response.status}，无法读取`)
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength > FEED_MAX_BYTES) throw new Error('订阅源内容超过 2MB，暂不支持')
  return parseFeed(decodeFeedXml(buffer))
}

function articleValues(feedId: string, feed: ParsedFeed, feedUrl: string, now: Date) {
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

/** 拉取订阅源并同步文章：新文章入库，已有文章更新标题/摘要/正文，返回新增篇数。调用方已确认 feed 属于该用户 */
async function syncFeed(db: RssDb, feedId: string, url: string): Promise<number> {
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

export const listRss = createServerFn({ method: 'GET' })
  .middleware([rssAccess])
  .handler(async ({ context }) => {
    const feedRows = await context.db
      .select({ ...getTableColumns(rssFeed), articleCount: sql<number>`count(${rssArticle.id})` })
      .from(rssFeed)
      .leftJoin(rssArticle, eq(rssArticle.feedId, rssFeed.id))
      .where(eq(rssFeed.ownerId, context.ownerId))
      .groupBy(rssFeed.id)
      .orderBy(desc(rssFeed.createdAt))
    const articleRows = await context.db
      .select({
        id: rssArticle.id,
        feedId: rssArticle.feedId,
        feedTitle: rssFeed.title,
        title: rssArticle.title,
        url: rssArticle.url,
        summary: rssArticle.summary,
        publishedAt: rssArticle.publishedAt,
      })
      .from(rssArticle)
      .innerJoin(rssFeed, eq(rssArticle.feedId, rssFeed.id))
      .where(eq(rssFeed.ownerId, context.ownerId))
      .orderBy(
        sql`${rssArticle.publishedAt} is null asc`,
        desc(rssArticle.publishedAt),
        desc(rssArticle.createdAt),
      )
      .limit(LIST_LIMIT)
    return {
      feeds: feedRows.map((row) => ({ ...row, articleCount: Number(row.articleCount) })),
      articles: articleRows,
    }
  })

export const addRssFeed = createServerFn({ method: 'POST' })
  .middleware([rssAccess])
  .validator((data: { url?: string }) => feedUrlSchema.parse(data?.url ?? ''))
  .handler(async ({ context, data: url }) => {
    const existing = await context.db
      .select({ id: rssFeed.id })
      .from(rssFeed)
      .where(and(eq(rssFeed.ownerId, context.ownerId), eq(rssFeed.url, url)))
    if (existing.length) throw new Error('已经订阅过这个源了')

    const parsed = await fetchParsedFeed(url)
    const now = nowSeconds()
    const feedId = crypto.randomUUID()
    const feed: ParsedFeed = { ...parsed, title: parsed.title || fallbackTitle(url) }
    // 新源还没有任何文章，feed 和分片文章在一个批次写入，保证要么全有要么全无且不超 D1 参数上限
    const insertFeed = context.db.insert(rssFeed).values({
      id: feedId,
      ownerId: context.ownerId,
      title: feed.title,
      url,
      siteUrl: feed.siteUrl,
      description: feed.description,
      lastFetchedAt: now,
      createdAt: now,
    })
    const insertArticles = chunkArray(
      articleValues(feedId, feed, url, now),
      ARTICLE_INSERT_CHUNK_SIZE,
    ).map((chunk) => context.db.insert(rssArticle).values(chunk).onConflictDoNothing())
    const statements: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
      insertFeed,
      ...insertArticles,
    ]
    await context.db.batch(statements)
    return { feedId, title: feed.title, imported: feed.articles.length }
  })

export const refreshRssFeed = createServerFn({ method: 'POST' })
  .middleware([rssAccess])
  .validator((data: { id?: string }) => z.object({ id: z.string().min(1) }).parse(data))
  .handler(async ({ context, data }) => {
    const rows = await context.db
      .select({ id: rssFeed.id, url: rssFeed.url })
      .from(rssFeed)
      .where(and(eq(rssFeed.id, data.id), eq(rssFeed.ownerId, context.ownerId)))
    const feed = rows[0]
    if (!feed) throw new Error('订阅源不存在或已被删除')
    return { imported: await syncFeed(context.db, feed.id, feed.url) }
  })

export const refreshAllRss = createServerFn({ method: 'POST' })
  .middleware([rssAccess])
  .handler(async ({ context }) => {
    const feeds = await context.db
      .select({ id: rssFeed.id, url: rssFeed.url })
      .from(rssFeed)
      .where(eq(rssFeed.ownerId, context.ownerId))
    let imported = 0
    let failed = 0
    for (const feed of feeds) {
      try {
        imported += await syncFeed(context.db, feed.id, feed.url)
      } catch {
        failed++
      }
    }
    return { imported, failed, total: feeds.length }
  })

export const removeRssFeed = createServerFn({ method: 'POST' })
  .middleware([rssAccess])
  .validator((data: { id?: string }) => z.object({ id: z.string().min(1) }).parse(data))
  .handler(async ({ context, data }) => {
    // 不依赖外键级联，和小说模块一样显式批量删除
    const owned = await context.db
      .select({ id: rssFeed.id })
      .from(rssFeed)
      .where(and(eq(rssFeed.id, data.id), eq(rssFeed.ownerId, context.ownerId)))
    if (!owned.length) throw new Error('订阅源不存在或已被删除')
    await context.db.batch([
      context.db.delete(rssArticle).where(eq(rssArticle.feedId, data.id)),
      context.db.delete(rssFeed).where(eq(rssFeed.id, data.id)),
    ])
    return {}
  })

export const getRssArticle = createServerFn({ method: 'GET' })
  .middleware([rssAccess])
  .validator((data: { id?: string }) => z.object({ id: z.string().min(1) }).parse(data))
  .handler(async ({ context, data }): Promise<RssArticleDetail> => {
    const rows = await context.db
      .select({
        id: rssArticle.id,
        feedId: rssArticle.feedId,
        feedTitle: rssFeed.title,
        title: rssArticle.title,
        url: rssArticle.url,
        summary: rssArticle.summary,
        content: rssArticle.content,
        publishedAt: rssArticle.publishedAt,
      })
      .from(rssArticle)
      .innerJoin(rssFeed, eq(rssArticle.feedId, rssFeed.id))
      .where(and(eq(rssArticle.id, data.id), eq(rssFeed.ownerId, context.ownerId)))
      .limit(1)
    const row = rows[0]
    if (!row) throw new Error('文章不存在或已被删除')
    return row
  })
