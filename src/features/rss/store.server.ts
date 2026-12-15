import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm'

import { rssArticle, rssFeed } from '../../../db/schema/rss'
import type { Database } from '../../lib/db.server'
import type { RssArticleDetail } from './model'

const LIST_LIMIT = 300

// 列表只取摘要，长正文在打开文章后单独读取。
const articleSummary = {
  id: rssArticle.id,
  feedId: rssArticle.feedId,
  feedTitle: rssFeed.title,
  title: rssArticle.title,
  url: rssArticle.url,
  summary: rssArticle.summary,
  publishedAt: rssArticle.publishedAt,
}

export async function loadReader(db: Database, ownerId: string) {
  const [feedRows, articleRows] = await Promise.all([
    db
      .select({ ...getTableColumns(rssFeed), articleCount: sql<number>`count(${rssArticle.id})` })
      .from(rssFeed)
      .leftJoin(rssArticle, eq(rssArticle.feedId, rssFeed.id))
      .where(eq(rssFeed.ownerId, ownerId))
      .groupBy(rssFeed.id)
      .orderBy(desc(rssFeed.createdAt)),
    db
      .select(articleSummary)
      .from(rssArticle)
      .innerJoin(rssFeed, eq(rssArticle.feedId, rssFeed.id))
      .where(eq(rssFeed.ownerId, ownerId))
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
}

export async function loadArticle(
  db: Database,
  ownerId: string,
  id: string,
): Promise<RssArticleDetail> {
  const rows = await db
    .select({ ...articleSummary, content: rssArticle.content })
    .from(rssArticle)
    .innerJoin(rssFeed, eq(rssArticle.feedId, rssFeed.id))
    .where(and(eq(rssArticle.id, id), eq(rssFeed.ownerId, ownerId)))
    .limit(1)
  const row = rows[0]
  if (!row) throw new Error('文章不存在或已被删除')
  return row
}

export async function requireOwnedFeed(db: Database, ownerId: string, id: string) {
  const [feed] = await db
    .select({ id: rssFeed.id, url: rssFeed.url })
    .from(rssFeed)
    .where(and(eq(rssFeed.id, id), eq(rssFeed.ownerId, ownerId)))
  if (!feed) throw new Error('订阅源不存在或已被删除')
  return feed
}

export async function removeFeed(db: Database, ownerId: string, id: string) {
  const feed = await requireOwnedFeed(db, ownerId, id)
  // 不依赖外键级联，显式批量删除。
  await db.batch([
    db.delete(rssArticle).where(eq(rssArticle.feedId, feed.id)),
    db.delete(rssFeed).where(and(eq(rssFeed.id, feed.id), eq(rssFeed.ownerId, ownerId))),
  ])
}
