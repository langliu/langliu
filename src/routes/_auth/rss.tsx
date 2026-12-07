import { createFileRoute } from '@tanstack/react-router'

import { AppShell } from '~/components/app-shell'
import { RssReader } from '~/components/rss/reader'
import { getNavBoard } from '~/lib/nav'
import { listNovels } from '~/lib/novels'
import { listRss } from '~/lib/rss'

export const Route = createFileRoute('/_auth/rss')({
  validateSearch: (search): { feed?: string; article?: string } => ({
    feed: typeof search.feed === 'string' ? search.feed : undefined,
    article: typeof search.article === 'string' ? search.article : undefined,
  }),
  loader: async () => {
    const [board, novels, rss] = await Promise.all([getNavBoard(), listNovels(), listRss()])
    return { board, novels, rss }
  },
  head: () => ({ meta: [{ title: 'RSS 订阅' }] }),
  component: RssPage,
})

function RssPage() {
  const { email } = Route.useRouteContext()
  const { board, novels, rss } = Route.useLoaderData()
  const { feed, article } = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <AppShell
      email={email}
      board={board}
      novels={novels}
      rss={{
        feeds: rss.feeds.map((item) => ({
          id: item.id,
          title: item.title,
          articleCount: item.articleCount,
        })),
        articles: rss.articles.length,
      }}
      lockViewport
    >
      <RssReader
        feeds={rss.feeds}
        articles={rss.articles}
        feedId={feed}
        articleId={article}
        onFeedChange={(id) => navigate({ search: id ? { feed: id } : {}, resetScroll: false })}
        onArticleChange={(id) =>
          navigate({ search: id ? { feed, article: id } : { feed }, resetScroll: false })
        }
      />
    </AppShell>
  )
}
