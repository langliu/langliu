import { ExternalLink, Search, Star, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { cn } from '~/lib/utils'

import { scopeKey, type RssArticleSummary, type RssFeedSummary, type RssView } from '../model'
import { formatRssDate, formatRssShortDate } from '../view'

const VIEW_OPTIONS: ReadonlyArray<{ value: RssView; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'unread', label: '未读' },
  { value: 'starred', label: '星标' },
]

const chipClass = 'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors'
const badgeClass = 'rounded-full px-1.5 text-[10px] tabular-nums text-brand'

export function RssArticleList({
  feeds,
  activeFeed,
  visible,
  feedId,
  articleId,
  view,
  focusMode,
  counts,
  query,
  nextCursor,
  loadingMore,
  loadError,
  loadFurther,
  onQueryChange,
  onFeedChange,
  onViewChange,
  onArticleChange,
  onToggleStar,
  onMarkRead,
}: {
  feeds: RssFeedSummary[]
  activeFeed?: RssFeedSummary
  /** 当前订阅源、视图和搜索条件下要显示的文章 */
  visible: RssArticleSummary[]
  feedId?: string
  articleId?: string
  view: RssView
  focusMode: boolean
  /** 当前范围内的总数、未读数、收藏数 */
  counts: { total: number; unread: number; starred: number }
  query: string
  nextCursor: string | null
  loadingMore: boolean
  loadError: string
  /** 取回下一页，返回其中有多少篇会显示在列表里 */
  loadFurther: () => Promise<number>
  onQueryChange: (query: string) => void
  onFeedChange: (id?: string) => void
  onViewChange: (view: RssView) => void
  onArticleChange: (id?: string) => void
  onToggleStar: (article: RssArticleSummary) => Promise<unknown>
  onMarkRead: (article: RssArticleSummary) => Promise<unknown>
}) {
  const listRef = useRef<HTMLOListElement | null>(null)
  const endRef = useRef<HTMLLIElement | null>(null)

  // 是否翻过页：决定列表末尾要不要显示「没有更多了」
  // 这一范围出现过下一页的游标就算翻过页，记下当时的范围，换了范围就不算数
  const [pagedIn, setPagedIn] = useState('')
  const scope = scopeKey({ feedId, view })
  if (nextCursor && pagedIn !== scope) setPagedIn(scope)
  const paged = pagedIn === scope
  // 没有搜索词时滚到列表底部自动取下一页；某一页没有带来任何可见文章时停下，改成手动加载。
  // 记下是在哪个范围里停下的，换了订阅源或视图就不再匹配，自动恢复。
  const [stoppedIn, setStoppedIn] = useState('')
  const autoLoad = !query.trim() && stoppedIn !== scope

  useEffect(() => {
    const sentinel = endRef.current
    if (!sentinel || !nextCursor || !autoLoad) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadFurther()
      },
      // 列表自身是滚动容器，提前一屏左右开始加载
      { root: listRef.current, rootMargin: '320px 0px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [autoLoad, loadFurther, nextCursor])

  // 切换文章时让当前这篇留在列表的可见范围内，用键盘连续翻篇时列表会跟着走
  useEffect(() => {
    if (!articleId) return
    listRef.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [articleId, visible])

  async function loadMore() {
    const shown = await loadFurther()
    if (shown === 0) setStoppedIn(scope)
  }

  function clearSearch() {
    onQueryChange('')
  }

  function emptyText(): string {
    const searching = query.trim().length > 0
    if (searching) return '没有匹配的文章'
    if (view === 'unread') return activeFeed ? '这个源没有未读文章' : '没有未读文章'
    if (view === 'starred') return '还没有收藏的文章，阅读时点星标即可收藏'
    return activeFeed ? '这个源还没有文章，点击右上角刷新试试' : '还没有文章'
  }

  const searchFurther = (
    <Button size='sm' variant='ghost' disabled={loadingMore} onClick={() => void loadMore()}>
      在更早的文章中搜索
    </Button>
  )

  return (
    <aside
      aria-label='文章列表'
      className={cn(
        'flex min-h-0 w-full flex-1 flex-col overflow-hidden border-border/60 bg-background lg:w-84 lg:flex-none lg:border-r xl:w-[24rem] 2xl:w-108',
        articleId && 'hidden lg:flex',
        articleId && focusMode && 'lg:hidden',
      )}
    >
      {/* 移动端订阅源横向快捷切换，角标是未读数 */}
      {feeds.length > 1 ? (
        <div className='flex items-center gap-1.5 overflow-x-auto border-b border-border/60 px-3 py-2 lg:hidden'>
          <button
            type='button'
            onClick={() => onFeedChange(undefined)}
            className={cn(
              chipClass,
              'inline-flex items-center gap-1.5',
              !activeFeed
                ? 'bg-brand/15 text-brand'
                : 'bg-muted/50 text-muted-foreground hover:text-foreground',
            )}
          >
            全部
            {counts.unread > 0 ? (
              <span className={cn(badgeClass, activeFeed && 'bg-brand/15')}>{counts.unread}</span>
            ) : null}
          </button>
          {feeds.map((feed) => (
            <button
              key={feed.id}
              type='button'
              onClick={() => onFeedChange(feed.id === feedId ? undefined : feed.id)}
              className={cn(
                chipClass,
                'inline-flex max-w-48 items-center gap-1.5',
                feed.id === feedId
                  ? 'bg-brand/15 text-brand'
                  : 'bg-muted/50 text-muted-foreground hover:text-foreground',
              )}
            >
              <span className='truncate'>{feed.title}</span>
              {feed.unreadCount > 0 ? (
                <span className={cn(badgeClass, feed.id !== feedId && 'bg-brand/15')}>
                  {feed.unreadCount}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {/* 列表搜索栏 */}
      <div className='flex h-11 shrink-0 items-center gap-2 border-b border-border/60 px-3'>
        <div className='relative flex-1'>
          <Search className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground' />
          <Input
            type='search'
            aria-label='搜索文章'
            className='h-7.5 border-transparent bg-muted/45 pr-7 pl-8 text-xs focus-visible:border-border'
            placeholder={activeFeed ? `在「${activeFeed.title}」中搜索…` : '搜索标题或摘要…'}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query ? (
            <button
              type='button'
              aria-label='清除搜索'
              onClick={clearSearch}
              className='absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground'
            >
              <X className='size-3' />
            </button>
          ) : null}
        </div>
        <span className='shrink-0 text-[11px] text-muted-foreground tabular-nums'>
          {visible.length} 篇
        </span>
      </div>

      {/* 全部 / 未读 / 星标 */}
      <div className='shrink-0 border-b border-border/60 px-3 py-1.5'>
        <fieldset
          aria-label='文章范围'
          className='flex items-center rounded-lg border border-border/60 bg-muted/40 p-0.5'
        >
          {VIEW_OPTIONS.map((option) => {
            const count =
              option.value === 'all'
                ? counts.total
                : option.value === 'unread'
                  ? counts.unread
                  : counts.starred
            return (
              <button
                key={option.value}
                type='button'
                aria-pressed={view === option.value}
                onClick={() => onViewChange(option.value)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                  view === option.value
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span>{option.label}</span>
                <span className='text-muted-foreground/80 tabular-nums'>{count}</span>
              </button>
            )
          })}
        </fieldset>
      </div>

      {visible.length === 0 ? (
        <div className='flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center text-sm text-muted-foreground'>
          <p>{emptyText()}</p>
          {query.trim() ? (
            <>
              <Button size='sm' variant='ghost' onClick={clearSearch}>
                清除搜索
              </Button>
              {nextCursor ? searchFurther : null}
            </>
          ) : null}
        </div>
      ) : (
        <ol
          ref={listRef}
          aria-label='文章'
          className='min-h-0 flex-1 divide-y divide-border/50 overflow-y-auto overscroll-contain'
        >
          {visible.map((article) => {
            const selected = article.id === articleId
            const unread = article.readAt === null
            const starred = article.starredAt !== null
            return (
              <li
                key={article.id}
                className={cn(
                  'group relative transition-colors',
                  selected ? 'bg-muted/60' : 'hover:bg-muted/30',
                )}
              >
                {selected ? (
                  <span
                    aria-hidden='true'
                    className='absolute inset-y-2 left-0 w-0.5 rounded-r-full bg-brand'
                  />
                ) : null}
                <div className='px-4 py-3.5'>
                  <button
                    type='button'
                    aria-current={selected ? 'true' : undefined}
                    className='block w-full text-left focus-visible:outline-none'
                    onClick={() => onArticleChange(article.id)}
                  >
                    <div className='flex items-start gap-2'>
                      {/* 未读圆点：已读的文章留出同样的位置，标题不会左右跳动 */}
                      <span
                        aria-hidden='true'
                        className={cn(
                          'mt-1.75 size-1.5 shrink-0 rounded-full',
                          unread && 'bg-brand',
                        )}
                      />
                      <div className='min-w-0 flex-1'>
                        <div className='flex items-start justify-between gap-2.5'>
                          <h3
                            className={cn(
                              'line-clamp-2 min-w-0 text-[13.5px] leading-snug wrap-anywhere transition-colors',
                              unread
                                ? 'font-semibold text-foreground'
                                : 'font-medium text-foreground/80',
                              selected && 'text-foreground',
                              'group-hover:text-brand',
                            )}
                          >
                            {unread ? <span className='sr-only'>未读：</span> : null}
                            {article.title}
                          </h3>
                          <time
                            dateTime={article.publishedAt?.toISOString()}
                            title={
                              article.publishedAt ? formatRssDate(article.publishedAt) : '时间未知'
                            }
                            className='mt-0.5 shrink-0 text-[11px] text-muted-foreground/80 tabular-nums'
                          >
                            {article.publishedAt ? formatRssShortDate(article.publishedAt) : ''}
                          </time>
                        </div>
                        {article.summary ? (
                          <p className='mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground/80'>
                            {article.summary}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </button>
                  <div className='mt-2 flex items-center justify-between gap-2 pl-3.5'>
                    <button
                      type='button'
                      className='min-w-0 truncate text-[11px] text-muted-foreground/75 transition-colors hover:text-brand'
                      onClick={() =>
                        onFeedChange(article.feedId === feedId ? undefined : article.feedId)
                      }
                    >
                      {article.feedTitle}
                    </button>
                    <div className='flex shrink-0 items-center gap-0.5'>
                      <button
                        type='button'
                        aria-pressed={starred}
                        aria-label={starred ? '取消收藏' : '收藏'}
                        title={starred ? '取消收藏' : '收藏'}
                        className={cn(
                          'rounded-sm p-0.5 transition-opacity',
                          starred
                            ? 'text-brand'
                            : 'text-muted-foreground/60 hover:text-brand lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100',
                        )}
                        onClick={() => void onToggleStar(article)}
                      >
                        <Star className={cn('size-3', starred && 'fill-current')} />
                      </button>
                      {article.url ? (
                        <a
                          href={article.url}
                          target='_blank'
                          rel='noreferrer noopener'
                          aria-label={`打开原文：${article.title}`}
                          title='打开原文'
                          className='shrink-0 rounded-sm p-0.5 text-muted-foreground/60 opacity-100 transition-opacity hover:text-brand lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100'
                          onClick={() => {
                            // 去原站看过了，就算读过
                            if (unread) void onMarkRead(article)
                          }}
                        >
                          <ExternalLink className='size-3' />
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              </li>
            )
          })}

          {/* 列表末尾：自动加载的哨兵，以及加载状态 */}
          <li
            ref={endRef}
            aria-hidden={loadingMore || loadError || !(nextCursor && autoLoad) ? undefined : 'true'}
            className='px-4 py-3 text-center text-xs text-muted-foreground'
          >
            {loadingMore ? (
              '加载中…'
            ) : loadError ? (
              <span className='inline-flex items-center gap-2'>
                <span className='text-destructive'>{loadError}</span>
                <Button size='xs' variant='outline' onClick={() => void loadMore()}>
                  重试
                </Button>
              </span>
            ) : nextCursor ? (
              autoLoad ? (
                // 只留一点高度给自动加载的哨兵，不显示文字
                <span className='block h-2' />
              ) : query.trim() ? (
                searchFurther
              ) : (
                <Button size='sm' variant='ghost' onClick={() => void loadMore()}>
                  加载更多
                </Button>
              )
            ) : paged ? (
              '没有更多了'
            ) : null}
          </li>
        </ol>
      )}
    </aside>
  )
}
