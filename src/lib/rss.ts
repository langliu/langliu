import { rssArticle, rssFeed } from '@schema'
import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { z } from 'zod'

import type { ParsedFeed } from './rss-parse'
import { authMiddleware } from './session'

const LIST_LIMIT = 300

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

export const listRss = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [feedRows, articleRows] = await Promise.all([
      context.db
        .select({ ...getTableColumns(rssFeed), articleCount: sql<number>`count(${rssArticle.id})` })
        .from(rssFeed)
        .leftJoin(rssArticle, eq(rssArticle.feedId, rssFeed.id))
        .where(eq(rssFeed.ownerId, context.ownerId))
        .groupBy(rssFeed.id)
        .orderBy(desc(rssFeed.createdAt)),
      context.db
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
        .limit(LIST_LIMIT),
    ])
    return {
      feeds: feedRows.map((row) => ({ ...row, articleCount: Number(row.articleCount) })),
      articles: articleRows,
    }
  })

export const addRssFeed = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: { url?: string }) => feedUrlSchema.parse(data?.url ?? ''))
  .handler(async ({ context, data: url }) => {
    const existing = await context.db
      .select({ id: rssFeed.id })
      .from(rssFeed)
      .where(and(eq(rssFeed.ownerId, context.ownerId), eq(rssFeed.url, url)))
    if (existing.length) throw new Error('已经订阅过这个源了')

    const {
      ARTICLE_INSERT_CHUNK_SIZE,
      articleValues,
      chunkArray,
      fallbackTitle,
      fetchParsedFeed,
      nowSeconds,
    } = await import('./rss.server')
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
  .middleware([authMiddleware])
  .validator((data: { id?: string }) => z.object({ id: z.string().min(1) }).parse(data))
  .handler(async ({ context, data }) => {
    const rows = await context.db
      .select({ id: rssFeed.id, url: rssFeed.url })
      .from(rssFeed)
      .where(and(eq(rssFeed.id, data.id), eq(rssFeed.ownerId, context.ownerId)))
    const feed = rows[0]
    if (!feed) throw new Error('订阅源不存在或已被删除')
    const { syncFeed } = await import('./rss.server')
    return { imported: await syncFeed(context.db, feed.id, feed.url) }
  })

export const refreshAllRss = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const feeds = await context.db
      .select({ id: rssFeed.id, url: rssFeed.url })
      .from(rssFeed)
      .where(eq(rssFeed.ownerId, context.ownerId))
    const { syncFeeds } = await import('./rss.server')
    return syncFeeds(context.db, feeds)
  })

export const removeRssFeed = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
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
  .middleware([authMiddleware])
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
