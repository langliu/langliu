// 三个列表范围：全部、只看未读、只看收藏
export const RSS_VIEWS = ['all', 'unread', 'starred'] as const

export type RssView = (typeof RSS_VIEWS)[number]

/** 一组列表数据所属的范围：某个订阅源（或不限）加一个视图。 */
export type RssScope = { feedId?: string; view: RssView }

export type RssFeedSummary = {
  id: string
  title: string
  url: string
  siteUrl: string
  description: string
  lastFetchedAt: Date | null
  createdAt: Date
  /** 这个源抓取过的全部文章数 */
  articleCount: number
  unreadCount: number
  starredCount: number
}

export type RssArticleSummary = {
  id: string
  feedId: string
  feedTitle: string
  title: string
  url: string
  summary: string
  publishedAt: Date | null
  /** 为空表示未读 */
  readAt: Date | null
  starredAt: Date | null
}

export type RssArticleDetail = RssArticleSummary & { content: string | null }

export type RssFeedCounts = Pick<RssFeedSummary, 'id' | 'unreadCount' | 'starredCount'>

/** 修改已读或收藏后返回的最新状态，页面据此更新列表和各订阅源的未读数。 */
export type RssArticleStateResult = Pick<RssArticleSummary, 'id' | 'readAt' | 'starredAt'> & {
  feeds: RssFeedCounts[]
}

/** 列表的一页。nextCursor 为空表示后面没有文章了。 */
export type RssReaderPage = {
  /** 仅首页返回订阅源，后续分页为空数组。 */
  feeds: RssFeedSummary[]
  articles: RssArticleSummary[]
  nextCursor: string | null
}

/** 解析地址栏里的 view；缺省或不认识时返回 undefined，按「全部」处理。 */
export function parseView(value: unknown): RssView | undefined {
  return RSS_VIEWS.find((view) => view === value)
}

/** 用作查询缓存和分页数据的键：范围变了就不能混用旧数据。 */
export function scopeKey(scope: RssScope): string {
  return `${scope.feedId ?? ''}|${scope.view}`
}

/** 各订阅源最新的计数，按 id 索引，方便覆盖到列表里的同一条上。 */
export function countIndex(feeds: RssFeedCounts[]): Map<string, RssFeedCounts> {
  return new Map(feeds.map((feed) => [feed.id, feed]))
}
