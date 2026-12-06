import { useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { ArrowLeft, ExternalLink, Plus, RefreshCw, Rss, Search, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'

import { PageHeader } from '~/components/app-shell'
import { ConfirmDialog } from '~/components/novels/confirm-dialog'
import { PlanSelect } from '~/components/plan/plan-select'
import { RssArticleContent } from '~/components/rss/article-content'
import { Button, buttonVariants } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { toast } from '~/components/ui/toast'
import {
  addRssFeed,
  getRssArticle,
  refreshAllRss,
  refreshRssFeed,
  removeRssFeed,
  type RssArticleDetail,
  type RssArticleSummary,
  type RssFeedSummary,
} from '~/lib/rss'
import { cn } from '~/lib/utils'

// 固定用 UTC，避免 SSR 与客户端时区不同导致水合不匹配
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'UTC',
})

function formatArticleDate(date: Date | null): string {
  return date ? dateFormat.format(date) : '时间未知'
}

function hostnameOf(rawUrl: string): string {
  if (!rawUrl) return ''
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '操作失败，请重试'
}

export function RssReader({
  feeds,
  articles,
  feedId,
  articleId,
  onFeedChange,
  onArticleChange,
}: {
  feeds: RssFeedSummary[]
  articles: RssArticleSummary[]
  feedId?: string
  articleId?: string
  onFeedChange: (id?: string) => void
  onArticleChange: (id?: string) => void
}) {
  const router = useRouter()
  const addFeed = useServerFn(addRssFeed)
  const refreshFeed = useServerFn(refreshRssFeed)
  const refreshEverything = useServerFn(refreshAllRss)
  const deleteFeed = useServerFn(removeRssFeed)

  const [url, setUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [refreshingAll, setRefreshingAll] = useState(false)
  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RssFeedSummary | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [refreshSeq, setRefreshSeq] = useState(0)

  const loadArticle = useServerFn(getRssArticle)
  const [detailCache, setDetailCache] = useState(() => new Map<string, RssArticleDetail>())
  const [failedArticleKey, setFailedArticleKey] = useState('')

  const detail = articleId ? (detailCache.get(articleId) ?? null) : null
  const requestKey = articleId ? `${articleId}:${refreshSeq}` : ''
  const hasCachedDetail = detail !== null
  const detailError =
    articleId && !hasCachedDetail && failedArticleKey === requestKey
      ? '文章加载失败，可能已被删除'
      : ''
  const detailLoading = Boolean(articleId && !hasCachedDetail && !detailError)

  useEffect(() => {
    if (!articleId || hasCachedDetail) return
    let cancelled = false
    loadArticle({ data: { id: articleId } })
      .then((row) => {
        if (cancelled) return
        setDetailCache((prev) => new Map(prev).set(articleId, row))
      })
      .catch(() => {
        if (!cancelled) setFailedArticleKey(requestKey)
      })
    return () => {
      cancelled = true
    }
  }, [articleId, hasCachedDetail, loadArticle, requestKey])

  const activeFeed = feeds.find((feed) => feed.id === feedId)
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? articles.filter((article) =>
        [article.title, article.summary, article.feedTitle].some((value) =>
          value.toLowerCase().includes(needle),
        ),
      )
    : activeFeed
      ? articles.filter((article) => article.feedId === activeFeed.id)
      : articles
  const feedItems = feeds.map((feed) => ({ value: feed.id, label: feed.title }))
  const mobileFeedItems = [{ value: 'all', label: '全部文章' }, ...feedItems]
  const detailHost = detail ? hostnameOf(detail.url) : ''

  async function submitUrl(event: FormEvent) {
    event.preventDefault()
    const value = url.trim()
    if (!value || adding) return
    setError('')
    setAdding(true)
    try {
      const result = await addFeed({ data: { url: value } })
      setUrl('')
      toast.add({
        title: `已订阅「${result.title}」，导入 ${result.imported} 篇文章`,
        type: 'success',
      })
      await router.invalidate()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setAdding(false)
    }
  }

  async function refreshOne(feed: RssFeedSummary) {
    if (refreshingId) return
    setError('')
    setRefreshingId(feed.id)
    try {
      const { imported } = await refreshFeed({ data: { id: feed.id } })
      setDetailCache(new Map())
      setFailedArticleKey('')
      setRefreshSeq((n) => n + 1)
      toast.add({
        title: imported
          ? `「${feed.title}」更新了 ${imported} 篇文章`
          : `「${feed.title}」没有新文章`,
        type: 'success',
      })
      await router.invalidate()
    } catch (cause) {
      toast.add({ title: '刷新失败', description: messageOf(cause), type: 'error' })
    } finally {
      setRefreshingId(null)
    }
  }

  async function refreshAll() {
    if (refreshingAll || feeds.length === 0) return
    setError('')
    setRefreshingAll(true)
    try {
      const { imported, failed, total } = await refreshEverything()
      setDetailCache(new Map())
      setFailedArticleKey('')
      setRefreshSeq((n) => n + 1)
      toast.add({
        title: failed
          ? `已更新 ${total - failed}/${total} 个源，新增 ${imported} 篇文章`
          : imported
            ? `全部更新完成，新增 ${imported} 篇文章`
            : '所有订阅源都是最新的',
        type: 'success',
      })
      await router.invalidate()
    } catch (cause) {
      toast.add({ title: '刷新失败', description: messageOf(cause), type: 'error' })
    } finally {
      setRefreshingAll(false)
    }
  }

  async function confirmRemove() {
    const feed = pendingDelete
    if (!feed || removingId) return
    setError('')
    setRemovingId(feed.id)
    try {
      await deleteFeed({ data: { id: feed.id } })
      setPendingDelete(null)
      setDetailCache((prev) => {
        const next = new Map(prev)
        for (const [id, item] of next) {
          if (item.feedId === feed.id) next.delete(id)
        }
        return next
      })
      if (feed.id === feedId) onFeedChange(undefined)
      if (detail?.feedId === feed.id) onArticleChange(undefined)
      toast.add({ title: `已取消订阅「${feed.title}」`, type: 'success' })
      await router.invalidate()
    } catch (cause) {
      toast.add({ title: '删除失败', description: messageOf(cause), type: 'error' })
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <div className='flex min-w-0 flex-1 flex-col bg-background'>
      <PageHeader
        title='RSS 订阅'
        description={feeds.length > 0 ? `${feeds.length} 个订阅源` : undefined}
        actions={
          <Button
            size='sm'
            variant='outline'
            onClick={refreshAll}
            disabled={refreshingAll || feeds.length === 0}
          >
            <RefreshCw className={cn(refreshingAll && 'animate-spin')} />
            刷新全部
          </Button>
        }
      />
      <section className='min-w-0 flex-1' aria-label='RSS 订阅'>
        <div className='px-4 pt-6 pb-5 md:px-6'>
          <h2 className='text-xl font-semibold tracking-tight'>订阅源</h2>
          <p className='mt-1 text-sm text-muted-foreground'>
            添加 RSS / Atom 地址，站内聚合标题和摘要；点击标题站内阅读，也可跳转原文。
          </p>
          <form onSubmit={submitUrl} className='mt-3 flex max-w-xl gap-2'>
            <Input
              type='url'
              inputMode='url'
              aria-label='订阅地址'
              placeholder='https://example.com/feed.xml'
              value={url}
              disabled={adding}
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button type='submit' size='sm' disabled={adding || !url.trim()}>
              {adding ? (
                '订阅中…'
              ) : (
                <>
                  <Plus />
                  订阅
                </>
              )}
            </Button>
          </form>
          {error ? (
            <p role='alert' className='mt-2 text-sm text-destructive'>
              {error}
            </p>
          ) : null}
        </div>

        {feeds.length === 0 ? (
          <div className='flex flex-col items-center border-t border-border px-4 py-20 text-center'>
            <Rss className='mb-4 size-9 rounded-lg border border-border bg-muted p-2 text-brand' />
            <p className='text-sm font-medium'>还没有订阅源</p>
            <p className='mt-1 text-sm text-muted-foreground'>
              在上面粘贴一个 RSS / Atom 地址开始订阅。
            </p>
          </div>
        ) : (
          <div className='grid min-w-0 gap-0 border-t border-border lg:grid-cols-[15rem_minmax(0,1fr)]'>
            <aside
              aria-label='订阅源列表'
              className='border-border/70 px-4 py-4 md:px-6 lg:border-r lg:px-3'
            >
              <div className='hidden lg:block'>
                <div className='flex items-center justify-between px-2.5 pb-2'>
                  <h3 className='text-xs font-medium tracking-wider text-muted-foreground'>
                    订阅源
                  </h3>
                  <span className='text-xs text-muted-foreground tabular-nums'>{feeds.length}</span>
                </div>
                <ul className='space-y-0.5'>
                  {feedItems.length > 1 ? (
                    <li>
                      <button
                        type='button'
                        className={cn(
                          'flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] transition-colors hover:bg-muted/60',
                          activeFeed
                            ? 'text-muted-foreground'
                            : 'bg-muted/70 font-medium text-foreground',
                        )}
                        onClick={() => onFeedChange(undefined)}
                      >
                        <Rss className='size-3.5 shrink-0 text-muted-foreground' />
                        <span className='min-w-0 flex-1 truncate'>全部文章</span>
                        <span className='text-xs text-muted-foreground tabular-nums'>
                          {articles.length}
                        </span>
                      </button>
                    </li>
                  ) : null}
                  {feeds.map((feed) => (
                    <li
                      key={feed.id}
                      className={cn(
                        'group flex items-center gap-0.5 rounded-md pr-0.5',
                        feed.id === feedId && 'bg-muted/70',
                      )}
                    >
                      <button
                        type='button'
                        className='flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 text-left text-[13px] transition-colors hover:bg-muted/60'
                        title={feed.title}
                        onClick={() => onFeedChange(feed.id === feedId ? undefined : feed.id)}
                      >
                        <span
                          className={cn(
                            'size-1.5 shrink-0 rounded-full',
                            feed.id === feedId ? 'bg-brand' : 'bg-muted-foreground/40',
                          )}
                        />
                        <span
                          className={cn(
                            'min-w-0 flex-1 truncate',
                            feed.id === feedId ? 'font-medium' : 'text-muted-foreground',
                          )}
                        >
                          {feed.title}
                        </span>
                        <span className='text-xs text-muted-foreground tabular-nums'>
                          {feed.articleCount}
                        </span>
                      </button>
                      <Button
                        size='icon-xs'
                        variant='ghost'
                        aria-label={`刷新 ${feed.title}`}
                        title={`刷新 ${feed.title}`}
                        disabled={refreshingId !== null}
                        onClick={() => refreshOne(feed)}
                      >
                        <RefreshCw
                          className={cn(
                            'text-muted-foreground',
                            refreshingId === feed.id && 'animate-spin',
                          )}
                        />
                      </Button>
                      <Button
                        size='icon-xs'
                        variant='ghost'
                        aria-label={`删除 ${feed.title}`}
                        title={`删除 ${feed.title}`}
                        disabled={removingId !== null}
                        className='hover:text-destructive'
                        onClick={() => setPendingDelete(feed)}
                      >
                        <Trash2 className='text-muted-foreground' />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className='lg:hidden'>
                <PlanSelect
                  triggerId='rss-feed-filter'
                  label='按订阅源筛选'
                  className='w-full'
                  items={mobileFeedItems}
                  value={activeFeed?.id ?? 'all'}
                  onValueChange={(value) =>
                    onFeedChange(!value || value === 'all' ? undefined : value)
                  }
                />
              </div>
            </aside>

            <div className='min-w-0'>
              {articleId ? (
                <div>
                  <div className='sticky top-0 z-10 flex items-center gap-1 border-b border-border/70 bg-background/90 px-4 py-2 backdrop-blur-md md:px-6'>
                    <Button size='xs' variant='ghost' onClick={() => onArticleChange(undefined)}>
                      <ArrowLeft />
                      返回列表
                    </Button>
                    {detail?.url ? (
                      <a
                        href={detail.url}
                        target='_blank'
                        rel='noreferrer noopener'
                        className={cn(buttonVariants({ size: 'xs', variant: 'ghost' }), 'ml-auto')}
                      >
                        打开原文
                        <ExternalLink />
                      </a>
                    ) : null}
                  </div>
                  {detailLoading && !detail ? (
                    <div className='mx-auto max-w-[44rem] px-4 py-10 md:px-8'>
                      <div className='h-6 w-2/3 animate-pulse rounded bg-muted' />
                      <div className='mt-4 h-3 w-1/3 animate-pulse rounded bg-muted' />
                      <div className='mt-8 h-3 w-full animate-pulse rounded bg-muted' />
                      <div className='mt-2.5 h-3 w-5/6 animate-pulse rounded bg-muted' />
                      <div className='mt-2.5 h-3 w-4/6 animate-pulse rounded bg-muted' />
                    </div>
                  ) : detailError ? (
                    <div className='px-4 py-14 text-center text-sm text-muted-foreground md:px-8'>
                      {detailError}
                    </div>
                  ) : detail ? (
                    <article className='mx-auto max-w-[44rem] px-4 py-8 md:px-8'>
                      <header className='border-b border-border/60 pb-5'>
                        <h1 className='text-2xl leading-snug font-semibold tracking-tight wrap-anywhere md:text-[26px]'>
                          {detail.title}
                        </h1>
                        <div className='mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground'>
                          <span className='rounded-md bg-muted/70 px-2 py-0.5 font-medium text-foreground/85'>
                            {detail.feedTitle}
                          </span>
                          <time
                            dateTime={detail.publishedAt?.toISOString()}
                            className='tabular-nums'
                          >
                            {formatArticleDate(detail.publishedAt)}
                          </time>
                          {detailHost ? (
                            <>
                              <span aria-hidden='true' className='text-border'>
                                ·
                              </span>
                              <span className='truncate'>{detailHost}</span>
                            </>
                          ) : null}
                        </div>
                      </header>
                      {detail.content ? (
                        <RssArticleContent
                          html={detail.content}
                          title={detail.title}
                          baseUrl={detail.url || undefined}
                        />
                      ) : (
                        <div className='mt-6 text-sm leading-7 text-muted-foreground'>
                          <p>{detail.summary || '这个源没有提供正文。'}</p>
                          {detail.url ? (
                            <p className='mt-2'>此源未提供全文，请点右上角「打开原文」阅读。</p>
                          ) : null}
                        </div>
                      )}
                    </article>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className='flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2 md:px-6'>
                    <div className='relative min-w-32 flex-1 sm:max-w-54'>
                      <Search className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground' />
                      <Input
                        type='search'
                        aria-label='搜索文章'
                        className='h-8 pl-8'
                        placeholder='搜索文章…'
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </div>
                    <span className='ml-auto text-xs text-muted-foreground tabular-nums'>
                      {visible.length} 篇
                    </span>
                  </div>
                  {visible.length === 0 ? (
                    <div className='flex flex-col items-center gap-2 px-4 py-14 text-center text-sm text-muted-foreground'>
                      <p>
                        {needle
                          ? '没有匹配的文章'
                          : activeFeed
                            ? '这个源还没有文章，点订阅源旁的刷新按钮试试'
                            : '还没有文章'}
                      </p>
                      {needle ? (
                        <Button size='sm' variant='ghost' onClick={() => setQuery('')}>
                          清除搜索
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <ol className='divide-y divide-border/70 pb-6'>
                      {visible.map((article) => (
                        <li key={article.id} className='px-4 py-3 md:px-6'>
                          <div className='flex items-baseline justify-between gap-3'>
                            <button
                              type='button'
                              className='min-w-0 text-left font-medium wrap-anywhere hover:text-brand'
                              onClick={() => onArticleChange(article.id)}
                            >
                              {article.title}
                            </button>
                            <div className='flex shrink-0 items-center gap-1.5'>
                              <time
                                className='text-xs text-muted-foreground tabular-nums'
                                dateTime={article.publishedAt?.toISOString()}
                              >
                                {formatArticleDate(article.publishedAt)}
                              </time>
                              {article.url ? (
                                <a
                                  href={article.url}
                                  target='_blank'
                                  rel='noreferrer noopener'
                                  aria-label={`打开原文：${article.title}`}
                                  title='打开原文'
                                  className='rounded-sm p-0.5 text-muted-foreground hover:text-brand'
                                >
                                  <ExternalLink className='size-3.5' />
                                </a>
                              ) : null}
                            </div>
                          </div>
                          {article.summary ? (
                            <p className='mt-1 line-clamp-2 text-sm text-muted-foreground'>
                              {article.summary}
                            </p>
                          ) : null}
                          <button
                            type='button'
                            className='mt-1.5 text-xs text-muted-foreground decoration-border underline-offset-4 hover:text-brand hover:underline'
                            onClick={() =>
                              onFeedChange(article.feedId === feedId ? undefined : article.feedId)
                            }
                          >
                            {article.feedTitle}
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </section>
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        title={`取消订阅「${pendingDelete?.title ?? ''}」？`}
        description='将删除这个订阅源和它抓取过的全部文章，此操作无法撤销。'
        pending={removingId !== null}
        onConfirm={confirmRemove}
      />
    </div>
  )
}
