import type { RssArticleSummary, RssFeedSummary, RssView } from './model'

type ArticleState = Pick<RssArticleSummary, 'id' | 'readAt' | 'starredAt'>

/**
 * 文章是否属于当前视图。正在阅读的那篇始终保留在列表里，
 * 否则在「未读」视图里读完一篇它就从列表消失，上下篇会跟着跳动。
 */
export function matchesView(article: ArticleState, view: RssView, activeId?: string): boolean {
  if (article.id === activeId) return true
  if (view === 'unread') return article.readAt === null
  if (view === 'starred') return article.starredAt !== null
  return true
}

/** 当前范围内的总数、未读数、收藏数；选了某个订阅源时就只算它自己。 */
export function scopeCounts(
  feeds: Pick<RssFeedSummary, 'id' | 'articleCount' | 'unreadCount' | 'starredCount'>[],
  feedId?: string,
): { total: number; unread: number; starred: number } {
  const scoped = feedId ? feeds.filter((feed) => feed.id === feedId) : feeds
  return scoped.reduce(
    (counts, feed) => ({
      total: counts.total + feed.articleCount,
      unread: counts.unread + feed.unreadCount,
      starred: counts.starred + feed.starredCount,
    }),
    { total: 0, unread: 0, starred: 0 },
  )
}

/**
 * 「全部标记已读」之后列表里各篇的状态：范围内的文章一律记为已读，
 * 保留原来的阅读时间和收藏状态。articles 需已合并过服务端确认的状态。
 */
export function markedRead(
  articles: RssArticleSummary[],
  feedId: string | undefined,
  stamp: Date,
): Map<string, Pick<RssArticleSummary, 'readAt' | 'starredAt'>> {
  const marks = new Map<string, Pick<RssArticleSummary, 'readAt' | 'starredAt'>>()
  for (const article of articles) {
    if (feedId && article.feedId !== feedId) continue
    marks.set(article.id, { readAt: article.readAt ?? stamp, starredAt: article.starredAt })
  }
  return marks
}

/** 按标题、摘要、订阅源名称搜索，大小写不敏感。needle 需已去掉首尾空白并转成小写。 */
export function searchArticles(articles: RssArticleSummary[], needle: string): RssArticleSummary[] {
  if (!needle) return articles
  return articles.filter((article) =>
    [article.title, article.summary, article.feedTitle].some((value) =>
      value.toLowerCase().includes(needle),
    ),
  )
}

// 固定用 UTC，避免 SSR 与客户端时区不同导致水合不匹配
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'UTC',
})

const shortDateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  timeZone: 'UTC',
})

/** 2026/12/04 这样的完整日期。 */
export function formatRssDate(date: Date): string {
  return dateFormat.format(date)
}

/** 只有月和日，用在列表里。 */
export function formatRssShortDate(date: Date): string {
  return shortDateFormat.format(date)
}
