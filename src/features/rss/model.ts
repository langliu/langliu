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
