import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useMemo, useState } from 'react'

import { usePublishShellMenu } from '~/app/shell-menu'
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

export const Route = createFileRoute('/_auth/_app/rss')({
  validateSearch: (search): { feed?: string; article?: string; view?: RssView } => ({
    feed: typeof search.feed === 'string' ? search.feed : undefined,
    article: typeof search.article === 'string' ? search.article : undefined,
    view: parseView(search.view),
  }),
  // 只在订阅源或视图变化时重新取列表；文章之间切换由阅读器自己加载
  loaderDeps: ({ search: { feed, view } }) => ({ feed, view }),
  loader: async ({ deps }) => {
    const page = await listRss({ data: { feed: deps.feed, view: deps.view ?? 'all' } })
    return {
      rss: { ...page, key: scopeKey({ feedId: deps.feed, view: deps.view ?? 'all' }) },
      menu: {
        rss: {
          feeds: page.feeds.map(({ id, title, unreadCount }) => ({ id, title, unreadCount })),
          unread: page.feeds.reduce((sum, item) => sum + item.unreadCount, 0),
        },
      },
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
  const { rss } = Route.useLoaderData()
  const { feed, article, view } = Route.useSearch()
  const navigate = Route.useNavigate()
  // 阅读中改了已读或收藏，侧栏先按服务端返回的计数更新；加载器下次取回新数据后以它为准
  const [counts, setCounts] = useState<{ base: RssReaderPage; feeds: RssFeedCounts[] } | null>(null)
  const latest = useMemo(
    () => (counts?.base === rss ? countIndex(counts.feeds) : null),
    [counts, rss],
  )
  usePublishShellMenu(
    useMemo(
      () =>
        latest
          ? {
              rss: {
                feeds: rss.feeds.map((item) => ({
                  id: item.id,
                  title: item.title,
                  unreadCount: latest.get(item.id)?.unreadCount ?? item.unreadCount,
                })),
                unread: rss.feeds.reduce(
                  (sum, item) => sum + (latest.get(item.id)?.unreadCount ?? item.unreadCount),
                  0,
                ),
              },
            }
          : undefined,
      [rss, latest],
    ),
  )
  const handleCountsChange = useCallback(
    (feeds: RssFeedCounts[]) => setCounts({ base: rss, feeds }),
    [rss],
  )

  return (
    <RssReader
      source={rss}
      feedId={feed}
      articleId={article}
      view={view ?? 'all'}
      onFeedChange={(id) =>
        navigate({ search: (prev) => toSearch(id, prev.view), resetScroll: false })
      }
      onViewChange={(next) =>
        navigate({ search: (prev) => toSearch(prev.feed, next, prev.article), resetScroll: false })
      }
      onCountsChange={handleCountsChange}
      onArticleChange={(id) =>
        navigate({
          search: (prev) => toSearch(prev.feed, prev.view, id),
          resetScroll: false,
        })
      }
    />
  )
}
