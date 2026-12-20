import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useState } from 'react'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'
import { RssReader } from '~/features/rss/components/reader'
import { listRss } from '~/features/rss/functions'
import {
  countIndex,
  parseView,
  scopeKey,
  type RssFeedCounts,
  type RssReaderPage,
  type RssView,
} from '~/features/rss/model'

export const Route = createFileRoute('/_auth/rss')({
  validateSearch: (search): { feed?: string; article?: string; view?: RssView } => ({
    feed: typeof search.feed === 'string' ? search.feed : undefined,
    article: typeof search.article === 'string' ? search.article : undefined,
    view: parseView(search.view),
  }),
  // 只在订阅源或视图变化时重新取列表；文章之间切换由阅读器自己加载
  loaderDeps: ({ search: { feed, view } }) => ({ feed, view }),
  loader: async ({ deps }) => {
    const [shell, page] = await Promise.all([
      loadShellData(),
      listRss({ data: { feed: deps.feed, view: deps.view ?? 'all' } }),
    ])
    return {
      ...shell,
      rss: { ...page, key: scopeKey({ feedId: deps.feed, view: deps.view ?? 'all' }) },
    }
  },
  head: () => ({ meta: [{ title: 'RSS 订阅' }] }),
  component: RssPage,
})

/** 「全部」是默认视图，不写进地址 */
function toSearch(feed: string | undefined, view: RssView | undefined, article?: string) {
  return { feed, view: view === 'all' ? undefined : view, article }
}

function RssPage() {
  const { email } = Route.useRouteContext()
  const { board, novels, rss } = Route.useLoaderData()
  const { feed, article, view } = Route.useSearch()
  const navigate = Route.useNavigate()
  // 阅读中改了已读或收藏，侧栏先按服务端返回的计数更新；加载器下次取回新数据后以它为准
  const [counts, setCounts] = useState<{ base: RssReaderPage; feeds: RssFeedCounts[] } | null>(null)
  const latest = counts?.base === rss ? countIndex(counts.feeds) : null
  const unreadOf = (item: RssReaderPage['feeds'][number]) =>
    (latest?.get(item.id) ?? item).unreadCount
  const unread = rss.feeds.reduce((sum, item) => sum + unreadOf(item), 0)
  const handleCountsChange = useCallback(
    (feeds: RssFeedCounts[]) => setCounts({ base: rss, feeds }),
    [rss],
  )

  return (
    <AppShell
      email={email}
      board={board}
      novels={novels}
      rss={{
        feeds: rss.feeds.map((item) => ({
          id: item.id,
          title: item.title,
          unreadCount: unreadOf(item),
        })),
        unread,
      }}
      lockViewport
    >
      <RssReader
        source={rss}
        feedId={feed}
        articleId={article}
        view={view ?? 'all'}
        onFeedChange={(id) =>
          navigate({ search: (prev) => toSearch(id, prev.view), resetScroll: false })
        }
        onViewChange={(next) =>
          navigate({
            search: (prev) => toSearch(prev.feed, next, prev.article),
            resetScroll: false,
          })
        }
        onCountsChange={handleCountsChange}
        onArticleChange={(id) =>
          navigate({
            search: (prev) => toSearch(prev.feed, prev.view, id),
            resetScroll: false,
          })
        }
      />
    </AppShell>
  )
}
