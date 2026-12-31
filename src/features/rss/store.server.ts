import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, sql } from 'drizzle-orm'

import { rssArticle, rssFeed } from '../../../db/schema/rss'
import type { Database } from '../../lib/db.server'
import { decodeCursor, encodeCursor } from './cursor'
import type {
  RssArticleDetail,
  RssArticleStateResult,
  RssFeedCounts,
  RssFeedSummary,
  RssReaderPage,
  RssScope,
} from './model'

/** 与 Drizzle SQLite integer(mode: 'timestamp') 对齐到整秒，便于精确比对 */
export function nowSeconds(): Date {
  return new Date(Math.floor(Date.now() / 1000) * 1000)
}

// 每页 100 篇；列表只取摘要，长正文在打开文章后单独读取。
const PAGE_SIZE = 100

const articleSummary = {
  id: rssArticle.id,
  feedId: rssArticle.feedId,
  feedTitle: rssFeed.title,
  title: rssArticle.title,
  url: rssArticle.url,
  summary: rssArticle.summary,
  publishedAt: rssArticle.publishedAt,
  readAt: rssArticle.readAt,
  starredAt: rssArticle.starredAt,
} as const

// 发布时间缺失的文章排在最后，其后按入库时间和 id 排序。这是一个全序，翻页游标靠它保证不重不漏。
const articleOrder = [
  sql`${rssArticle.publishedAt} is null asc`,
  desc(rssArticle.publishedAt),
  desc(rssArticle.createdAt),
  desc(rssArticle.id),
] as const

/** 订阅源列表，连同每个源的总数、未读数和收藏数。 */
function feedCountsQuery(db: Database, ownerId: string) {
  // 先按订阅源聚合文章，避免分组时为每篇文章复制订阅源的标题、描述等字段。
  const counts = db
    .select({
      feedId: rssArticle.feedId,
      total: sql<number>`count(*)`.as('total'),
      unread: sql<number>`count(*) - count(${rssArticle.readAt})`.as('unread'),
      starred: sql<number>`count(${rssArticle.starredAt})`.as('starred'),
    })
    .from(rssArticle)
    .where(inArray(rssArticle.feedId, ownedFeeds(db, ownerId)))
    .groupBy(rssArticle.feedId)
    .as('counts')
  return db
    .select({
      ...getTableColumns(rssFeed),
      articleCount: sql<number>`coalesce(${counts.total}, 0)`,
      unreadCount: sql<number>`coalesce(${counts.unread}, 0)`,
      starredCount: sql<number>`coalesce(${counts.starred}, 0)`,
    })
    .from(rssFeed)
    .leftJoin(counts, eq(counts.feedId, rssFeed.id))
    .where(eq(rssFeed.ownerId, ownerId))
    .orderBy(desc(rssFeed.createdAt))
}

function toCounts(row: RssFeedCounts): RssFeedCounts {
  return { id: row.id, unreadCount: row.unreadCount, starredCount: row.starredCount }
}

export async function loadFeeds(db: Database, ownerId: string): Promise<RssFeedSummary[]> {
  const rows = await feedCountsQuery(db, ownerId)
  return rows.map((row) => ({
    ...row,
    articleCount: Number(row.articleCount),
    unreadCount: Number(row.unreadCount),
    starredCount: Number(row.starredCount),
  }))
}

function viewCondition(view: RssScope['view']) {
  if (view === 'unread') return isNull(rssArticle.readAt)
  if (view === 'starred') return isNotNull(rssArticle.starredAt)
  return undefined
}

/** 排在游标文章之后的文章。没有发布时间的文章排在最后，所以单独比较。 */
function afterCursor(cursor: ReturnType<typeof decodeCursor>) {
  const newer = sql`(${rssArticle.createdAt} < ${cursor.createdAt}
    or (${rssArticle.createdAt} = ${cursor.createdAt} and ${rssArticle.id} < ${cursor.id}))`
  if (cursor.publishedAt === null) {
    return sql`(${rssArticle.publishedAt} is null and ${newer})`
  }
  return sql`(${rssArticle.publishedAt} is null
    or ${rssArticle.publishedAt} < ${cursor.publishedAt}
    or (${rssArticle.publishedAt} = ${cursor.publishedAt} and ${newer}))`
}

/** 当前范围里排在游标之后的一页文章；游标为空时从最新一篇开始。 */
export async function loadReaderPage(
  db: Database,
  ownerId: string,
  scope: RssScope,
  cursor?: string | null,
): Promise<RssReaderPage> {
  const position = cursor ? decodeCursor(cursor) : null
  const [feeds, rows] = await Promise.all([
    // 后续分页仅追加文章，侧栏沿用首页和状态更新返回的计数。
    position ? [] : loadFeeds(db, ownerId),
    db
      .select({ ...articleSummary, createdAt: rssArticle.createdAt })
      .from(rssArticle)
      .innerJoin(rssFeed, eq(rssArticle.feedId, rssFeed.id))
      .where(
        and(
          eq(rssFeed.ownerId, ownerId),
          scope.feedId ? eq(rssArticle.feedId, scope.feedId) : undefined,
          viewCondition(scope.view),
          position ? afterCursor(position) : undefined,
        ),
      )
      .orderBy(...articleOrder)
      .limit(PAGE_SIZE + 1),
  ])
  // 多取的一篇只用来判断后面还有没有文章
  const kept = rows.slice(0, PAGE_SIZE)
  const last = kept[kept.length - 1]
  return {
    feeds,
    articles: kept.map(({ createdAt: _createdAt, ...article }) => article),
    nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null,
  }
}

export async function loadArticle(
  db: Database,
  ownerId: string,
  id: string,
): Promise<RssArticleDetail> {
  const [row] = await db
    .select({ ...articleSummary, content: rssArticle.content })
    .from(rssArticle)
    .innerJoin(rssFeed, eq(rssArticle.feedId, rssFeed.id))
    .where(and(eq(rssArticle.id, id), eq(rssFeed.ownerId, ownerId)))
    .limit(1)
  if (!row) {
    throw new Error('文章不存在或已被删除')
  }
  return row
}

/** 这个人的全部订阅源，用来把文章的修改限制在自己的数据里。 */
function ownedFeeds(db: Database, ownerId: string) {
  return db.select({ id: rssFeed.id }).from(rssFeed).where(eq(rssFeed.ownerId, ownerId))
}

/**
 * 修改一篇文章的已读或收藏状态，只改传入的那一项。
 * 标为已读时保留原来的阅读时间，这样改回未读再恢复时不会丢掉它。
 */
export async function setArticleState(
  db: Database,
  ownerId: string,
  input: { id: string; read?: boolean; starred?: boolean },
): Promise<RssArticleStateResult> {
  const now = nowSeconds()
  const stamp = Math.floor(now.getTime() / 1000)
  const [rows, counts] = await db.batch([
    db
      .update(rssArticle)
      .set({
        ...(input.read === undefined
          ? {}
          : {
              readAt: input.read ? sql`coalesce(${rssArticle.readAt}, ${stamp})` : null,
            }),
        ...(input.starred === undefined ? {} : { starredAt: input.starred ? now : null }),
      })
      .where(and(eq(rssArticle.id, input.id), inArray(rssArticle.feedId, ownedFeeds(db, ownerId))))
      .returning({ id: rssArticle.id, readAt: rssArticle.readAt, starredAt: rssArticle.starredAt }),
    feedCountsQuery(db, ownerId),
  ])
  const row = rows[0]
  if (!row) {
    throw new Error('文章不存在或已被删除')
  }
  return { ...row, feeds: counts.map(toCounts) }
}

/**
 * 把当前范围（某个订阅源，或全部订阅）里的未读文章标记为已读，
 * 返回改动的篇数和各订阅源最新的未读数。
 */
export async function markScopeRead(
  db: Database,
  ownerId: string,
  feedId?: string,
): Promise<{ updated: number; feeds: RssFeedCounts[] }> {
  if (feedId) {
    await requireOwnedFeed(db, ownerId, feedId)
  }
  // 归属条件写进更新语句本身：订阅源不属于这个人时，一行都不会被改到
  const scope = and(eq(rssFeed.ownerId, ownerId), feedId ? eq(rssFeed.id, feedId) : undefined)
  const [rows, counts] = await db.batch([
    db
      .update(rssArticle)
      .set({ readAt: nowSeconds() })
      .where(
        and(
          isNull(rssArticle.readAt),
          inArray(rssArticle.feedId, db.select({ id: rssFeed.id }).from(rssFeed).where(scope)),
        ),
      )
      .returning({ id: rssArticle.id }),
    feedCountsQuery(db, ownerId),
  ])
  return { updated: rows.length, feeds: counts.map(toCounts) }
}

export async function requireOwnedFeed(
  db: Database,
  ownerId: string,
  id: string,
): Promise<{ id: string; url: string }> {
  const [feed] = await db
    .select({ id: rssFeed.id, url: rssFeed.url })
    .from(rssFeed)
    .where(and(eq(rssFeed.id, id), eq(rssFeed.ownerId, ownerId)))
    .limit(1)
  if (!feed) {
    throw new Error('订阅源不存在或已被删除')
  }
  return feed
}

export async function removeFeed(db: Database, ownerId: string, id: string): Promise<void> {
  // 先确认订阅源是自己的，再删它下面的文章；否则会删到别人的
  const feed = await requireOwnedFeed(db, ownerId, id)
  // 不依赖外键级联，显式批量删除。
  await db.batch([
    db.delete(rssArticle).where(eq(rssArticle.feedId, feed.id)),
    db.delete(rssFeed).where(and(eq(rssFeed.id, feed.id), eq(rssFeed.ownerId, ownerId))),
  ])
}
