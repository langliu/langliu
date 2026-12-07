import { useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  ListTree,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import { PageHeader } from '~/components/app-shell'
import { ConfirmDialog } from '~/components/novels/confirm-dialog'
import { RssArticleContent, type RssFontSize } from '~/components/rss/article-content'
import { Badge } from '~/components/ui/badge'
import { Button, buttonVariants } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import { Skeleton } from '~/components/ui/skeleton'
import { toast } from '~/components/ui/toast'
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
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
import { prepareRssArticle, type RssHeading } from '~/lib/rss-content'
import { cn } from '~/lib/utils'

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

const FONT_SIZE_KEY = 'rss:font-size'
const FONT_SIZE_EVENT = 'rss:font-size-change'
const FONT_SIZE_OPTIONS: ReadonlyArray<{ value: RssFontSize; label: string }> = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
]

type RssReadWidth = 'normal' | 'wide' | 'full'

const READ_WIDTH_KEY = 'rss:read-width'
const READ_WIDTH_EVENT = 'rss:read-width-change'
const READ_WIDTH_OPTIONS: ReadonlyArray<{ value: RssReadWidth; label: string; className: string }> =
  [
    { value: 'normal', label: '标准', className: 'max-w-[58rem]' },
    { value: 'wide', label: '宽版', className: 'max-w-[76rem]' },
    { value: 'full', label: '铺满', className: 'max-w-none' },
  ]

const EMPTY_HEADINGS: RssHeading[] = []

function subscribeFontSize(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange)
  window.addEventListener(FONT_SIZE_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', onStoreChange)
    window.removeEventListener(FONT_SIZE_EVENT, onStoreChange)
  }
}

function readFontSize(): RssFontSize {
  const value = localStorage.getItem(FONT_SIZE_KEY)
  return value === 'sm' || value === 'md' || value === 'lg' ? value : 'md'
}

function writeFontSize(value: RssFontSize) {
  localStorage.setItem(FONT_SIZE_KEY, value)
  window.dispatchEvent(new Event(FONT_SIZE_EVENT))
}

function useRssFontSize(): RssFontSize {
  return useSyncExternalStore(subscribeFontSize, readFontSize, () => 'md')
}

function subscribeReadWidth(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange)
  window.addEventListener(READ_WIDTH_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', onStoreChange)
    window.removeEventListener(READ_WIDTH_EVENT, onStoreChange)
  }
}

function readWidthPref(): RssReadWidth {
  const value = localStorage.getItem(READ_WIDTH_KEY)
  return value === 'normal' || value === 'wide' || value === 'full' ? value : 'wide'
}

function writeReadWidth(value: RssReadWidth) {
  localStorage.setItem(READ_WIDTH_KEY, value)
  window.dispatchEvent(new Event(READ_WIDTH_EVENT))
}

function useRssReadWidth(): RssReadWidth {
  return useSyncExternalStore(subscribeReadWidth, readWidthPref, () => 'wide')
}

function formatArticleDate(date: Date | null): string {
  return date ? dateFormat.format(date) : '时间未知'
}

function formatShortDate(date: Date | null): string {
  return date ? shortDateFormat.format(date) : ''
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

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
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
  const loadArticle = useServerFn(getRssArticle)

  const fontSize = useRssFontSize()
  const readWidth = useRssReadWidth()
  const readWidthClass =
    READ_WIDTH_OPTIONS.find((option) => option.value === readWidth)?.className ?? 'max-w-[76rem]'
  const readerScrollerRef = useRef<HTMLDivElement | null>(null)

  const [manageOpen, setManageOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [url, setUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [refreshingAll, setRefreshingAll] = useState(false)
  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RssFeedSummary | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [refreshSeq, setRefreshSeq] = useState(0)

  const [detailCache, setDetailCache] = useState(() => new Map<string, RssArticleDetail>())
  const [failedArticleKey, setFailedArticleKey] = useState('')
  const [activeHeadingId, setActiveHeadingId] = useState('')

  const detail = articleId ? (detailCache.get(articleId) ?? null) : null
  const prepared = useMemo(
    () =>
      detail?.content
        ? prepareRssArticle(detail.content, {
            title: detail.title,
            baseUrl: detail.url || undefined,
          })
        : null,
    [detail],
  )
  const headings = prepared?.headings ?? EMPTY_HEADINGS
  const showToc = headings.length >= 2
  const currentHeadingId = headings.some((item) => item.id === activeHeadingId)
    ? activeHeadingId
    : (headings[0]?.id ?? '')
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

  // 切换文章时将右侧阅读区滚回顶部
  useEffect(() => {
    if (!articleId) return
    readerScrollerRef.current?.scrollTo({ top: 0 })
  }, [articleId])

  // 宽屏目录跟随当前阅读小节高亮
  useEffect(() => {
    const scroller = readerScrollerRef.current
    if (!scroller || !showToc) return
    const nodes = headings
      .map((item) => scroller.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`))
      .filter((el): el is HTMLElement => el !== null)
    if (nodes.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntry = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visibleEntry?.target.id) {
          setActiveHeadingId(visibleEntry.target.id)
        }
      },
      {
        root: scroller,
        rootMargin: '-8% 0px -72% 0px',
        threshold: 0,
      },
    )
    for (const node of nodes) {
      observer.observe(node)
    }
    return () => observer.disconnect()
  }, [articleId, headings, showToc])

  const activeFeed = feeds.find((feed) => feed.id === feedId)
  const scopedArticles = activeFeed
    ? articles.filter((article) => article.feedId === activeFeed.id)
    : articles
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? scopedArticles.filter((article) =>
        [article.title, article.summary, article.feedTitle].some((value) =>
          value.toLowerCase().includes(needle),
        ),
      )
    : scopedArticles

  const currentIndex = articleId ? visible.findIndex((item) => item.id === articleId) : -1
  const prevArticle = currentIndex > 0 ? visible[currentIndex - 1] : null
  const nextArticle =
    currentIndex >= 0 && currentIndex < visible.length - 1 ? visible[currentIndex + 1] : null
  const detailHost = detail ? hostnameOf(detail.url) : ''

  // 键盘快捷键：J/↓ 下一篇、K/↑ 上一篇、F 切换专注阅读、Esc 退出专注或返回列表
  useEffect(() => {
    if (feeds.length === 0 || manageOpen || pendingDelete) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableElement(event.target)) return

      if (event.key === 'j' || event.key === 'ArrowDown') {
        const target = articleId ? nextArticle : visible[0]
        if (!target) return
        event.preventDefault()
        onArticleChange(target.id)
      } else if (event.key === 'k' || event.key === 'ArrowUp') {
        if (!prevArticle) return
        event.preventDefault()
        onArticleChange(prevArticle.id)
      } else if (event.key === 'f' && articleId) {
        event.preventDefault()
        setFocusMode((value) => !value)
      } else if (event.key === 'Escape') {
        if (focusMode) {
          event.preventDefault()
          setFocusMode(false)
        } else if (articleId) {
          event.preventDefault()
          onArticleChange(undefined)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    articleId,
    feeds.length,
    focusMode,
    manageOpen,
    nextArticle,
    onArticleChange,
    pendingDelete,
    prevArticle,
    visible,
  ])

  async function submitUrl(event: FormEvent) {
    event.preventDefault()
    const value = url.trim()
    if (!value || adding) return
    setError('')
    setAdding(true)
    try {
      const result = await addFeed({ data: { url: value } })
      setUrl('')
      setManageOpen(false)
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

  const headerTitle = activeFeed ? activeFeed.title : '全部文章'
  const headerDescription = activeFeed
    ? `${activeFeed.articleCount} 篇${activeFeed.lastFetchedAt ? ` · 更新于 ${formatArticleDate(activeFeed.lastFetchedAt)}` : ''}`
    : feeds.length > 0
      ? `${feeds.length} 个订阅源 · ${articles.length} 篇`
      : undefined

  return (
    <div className='flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background'>
      <PageHeader
        title={headerTitle}
        description={headerDescription}
        actions={
          <div className='flex items-center gap-1.5'>
            {activeFeed ? (
              <>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size='icon-sm'
                        variant='ghost'
                        aria-label={`刷新 ${activeFeed.title}`}
                        disabled={refreshingId !== null}
                        onClick={() => refreshOne(activeFeed)}
                      />
                    }
                  >
                    <RefreshCw className={cn(refreshingId === activeFeed.id && 'animate-spin')} />
                  </TooltipTrigger>
                  <TooltipContent>刷新当前源</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size='icon-sm'
                        variant='ghost'
                        aria-label={`取消订阅 ${activeFeed.title}`}
                        disabled={removingId !== null}
                        className='text-muted-foreground hover:text-destructive'
                        onClick={() => setPendingDelete(activeFeed)}
                      />
                    }
                  >
                    <Trash2 />
                  </TooltipTrigger>
                  <TooltipContent>取消订阅</TooltipContent>
                </Tooltip>
              </>
            ) : null}
            <Button
              size='sm'
              variant='outline'
              onClick={refreshAll}
              disabled={refreshingAll || feeds.length === 0}
            >
              <RefreshCw data-icon='inline-start' className={cn(refreshingAll && 'animate-spin')} />
              <span className='hidden sm:inline'>刷新全部</span>
            </Button>
            <Button
              size='sm'
              onClick={() => {
                setError('')
                setManageOpen(true)
              }}
            >
              <Plus data-icon='inline-start' />
              订阅
            </Button>
          </div>
        }
      />

      {feeds.length === 0 ? (
        <section
          aria-label='RSS 订阅空状态'
          className='flex flex-1 flex-col items-center justify-center px-4 py-16 text-center'
        >
          <div className='flex size-12 items-center justify-center rounded-2xl border border-border/70 bg-muted/60 text-brand shadow-sm'>
            <Rss className='size-5' />
          </div>
          <h2 className='mt-4 text-lg font-semibold tracking-tight'>开始你的 RSS 阅读</h2>
          <p className='mt-1.5 max-w-md text-sm text-muted-foreground'>
            粘贴 RSS 2.0 或 Atom 1.0 订阅地址，站内聚合更新与舒适排版阅读。
          </p>
          <form onSubmit={submitUrl} className='mt-6 flex w-full max-w-md gap-2'>
            <Input
              type='url'
              inputMode='url'
              aria-label='订阅地址'
              placeholder='https://example.com/feed.xml'
              value={url}
              disabled={adding}
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button type='submit' disabled={adding || !url.trim()}>
              {adding ? (
                '订阅中…'
              ) : (
                <>
                  <Plus data-icon='inline-start' />
                  订阅
                </>
              )}
            </Button>
          </form>
          {error ? (
            <p role='alert' className='mt-2.5 text-sm text-destructive'>
              {error}
            </p>
          ) : null}
        </section>
      ) : (
        <section
          aria-label='RSS 阅读工作台'
          className='flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row'
        >
          {/* 文章列表栏：移动端阅读时隐藏；桌面端专注模式时收起 */}
          <aside
            aria-label='文章列表'
            className={cn(
              'flex min-h-0 w-full flex-1 flex-col overflow-hidden border-border/60 bg-background lg:w-[21rem] lg:flex-none lg:border-r xl:w-[24rem] 2xl:w-[27rem]',
              articleId && 'hidden lg:flex',
              articleId && focusMode && 'lg:hidden',
            )}
          >
            {/* 移动端订阅源横向快捷切换 */}
            {feeds.length > 1 ? (
              <div className='flex items-center gap-1.5 overflow-x-auto border-b border-border/60 px-3 py-2 lg:hidden'>
                <button
                  type='button'
                  onClick={() => onFeedChange(undefined)}
                  className={cn(
                    'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                    !activeFeed
                      ? 'bg-brand/15 text-brand'
                      : 'bg-muted/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  全部 {articles.length}
                </button>
                {feeds.map((feed) => (
                  <button
                    key={feed.id}
                    type='button'
                    onClick={() => onFeedChange(feed.id === feedId ? undefined : feed.id)}
                    className={cn(
                      'max-w-40 shrink-0 truncate rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                      feed.id === feedId
                        ? 'bg-brand/15 text-brand'
                        : 'bg-muted/50 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {feed.title}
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
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query ? (
                  <button
                    type='button'
                    aria-label='清除搜索'
                    onClick={() => setQuery('')}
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

            {/* 文章列表 */}
            {visible.length === 0 ? (
              <div className='flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center text-sm text-muted-foreground'>
                <p>
                  {needle
                    ? '没有匹配的文章'
                    : activeFeed
                      ? '这个源还没有文章，点击右上角刷新试试'
                      : '还没有文章'}
                </p>
                {needle ? (
                  <Button size='sm' variant='ghost' onClick={() => setQuery('')}>
                    清除搜索
                  </Button>
                ) : null}
              </div>
            ) : (
              <ol className='min-h-0 flex-1 divide-y divide-border/50 overflow-y-auto overscroll-contain'>
                {visible.map((article) => {
                  const selected = article.id === articleId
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
                          <div className='flex items-start justify-between gap-2.5'>
                            <h3
                              className={cn(
                                'line-clamp-2 min-w-0 text-[13.5px] leading-snug font-medium wrap-anywhere transition-colors',
                                selected
                                  ? 'text-foreground'
                                  : 'text-foreground/90 group-hover:text-brand',
                              )}
                            >
                              {article.title}
                            </h3>
                            <time
                              dateTime={article.publishedAt?.toISOString()}
                              title={formatArticleDate(article.publishedAt)}
                              className='mt-0.5 shrink-0 text-[11px] text-muted-foreground/80 tabular-nums'
                            >
                              {formatShortDate(article.publishedAt)}
                            </time>
                          </div>
                          {article.summary ? (
                            <p className='mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground/80'>
                              {article.summary}
                            </p>
                          ) : null}
                        </button>
                        <div className='mt-2 flex items-center justify-between gap-2'>
                          <button
                            type='button'
                            className='min-w-0 truncate text-[11px] text-muted-foreground/75 transition-colors hover:text-brand'
                            onClick={() =>
                              onFeedChange(article.feedId === feedId ? undefined : article.feedId)
                            }
                          >
                            {article.feedTitle}
                          </button>
                          {article.url ? (
                            <a
                              href={article.url}
                              target='_blank'
                              rel='noreferrer noopener'
                              aria-label={`打开原文：${article.title}`}
                              title='打开原文'
                              className='shrink-0 rounded-sm p-0.5 text-muted-foreground/60 opacity-100 transition-opacity hover:text-brand lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100'
                            >
                              <ExternalLink className='size-3' />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </aside>

          {/* 正文阅读栏 */}
          <div
            className={cn(
              'rss-read-pane relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background',
              !articleId && 'hidden lg:flex',
            )}
          >
            {articleId ? (
              <>
                {/* 阅读工具栏 + 原生 CSS 滚动进度条 */}
                <div className='relative z-10 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-background/88 px-3 backdrop-blur-md md:px-5'>
                  <div className='flex items-center gap-1'>
                    <Button
                      size='xs'
                      variant='ghost'
                      className='lg:hidden'
                      onClick={() => onArticleChange(undefined)}
                    >
                      <ArrowLeft data-icon='inline-start' />
                      列表
                    </Button>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            size='icon-xs'
                            variant='ghost'
                            aria-label={focusMode ? '展开文章列表' : '专注阅读'}
                            className='hidden text-muted-foreground hover:text-foreground lg:inline-flex'
                            onClick={() => setFocusMode((value) => !value)}
                          />
                        }
                      >
                        {focusMode ? <PanelLeftOpen /> : <PanelLeftClose />}
                      </TooltipTrigger>
                      <TooltipContent>{focusMode ? '展开列表 (F)' : '专注阅读 (F)'}</TooltipContent>
                    </Tooltip>

                    <div className='ml-1 flex items-center gap-0.5'>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              size='icon-xs'
                              variant='ghost'
                              aria-label='上一篇'
                              disabled={!prevArticle}
                              onClick={() => prevArticle && onArticleChange(prevArticle.id)}
                            />
                          }
                        >
                          <ChevronUp />
                        </TooltipTrigger>
                        <TooltipContent>上一篇 (K)</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              size='icon-xs'
                              variant='ghost'
                              aria-label='下一篇'
                              disabled={!nextArticle}
                              onClick={() => nextArticle && onArticleChange(nextArticle.id)}
                            />
                          }
                        >
                          <ChevronDown />
                        </TooltipTrigger>
                        <TooltipContent>下一篇 (J)</TooltipContent>
                      </Tooltip>
                      {currentIndex >= 0 ? (
                        <span className='ml-1 hidden text-[11px] text-muted-foreground/75 tabular-nums sm:inline'>
                          {currentIndex + 1} / {visible.length}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className='flex items-center gap-2'>
                    <fieldset
                      aria-label='阅读宽度'
                      className='hidden items-center rounded-lg border border-border/60 bg-muted/40 p-0.5 md:inline-flex'
                    >
                      {READ_WIDTH_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type='button'
                          aria-pressed={readWidth === option.value}
                          onClick={() => writeReadWidth(option.value)}
                          className={cn(
                            'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
                            readWidth === option.value
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {option.label}
                        </button>
                      ))}
                    </fieldset>

                    <fieldset
                      aria-label='正文字号'
                      className='inline-flex items-center rounded-lg border border-border/60 bg-muted/40 p-0.5'
                    >
                      {FONT_SIZE_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type='button'
                          aria-pressed={fontSize === option.value}
                          onClick={() => writeFontSize(option.value)}
                          className={cn(
                            'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
                            fontSize === option.value
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {option.label}
                        </button>
                      ))}
                    </fieldset>

                    {detail?.url ? (
                      <a
                        href={detail.url}
                        target='_blank'
                        rel='noreferrer noopener'
                        className={buttonVariants({ size: 'xs', variant: 'ghost' })}
                      >
                        <span className='hidden sm:inline'>打开原文</span>
                        <ExternalLink data-icon='inline-end' />
                      </a>
                    ) : null}
                  </div>

                  <div
                    aria-hidden='true'
                    className='rss-read-progress pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-brand/85'
                  />
                </div>

                {/* 可滚动正文区 */}
                <div
                  ref={readerScrollerRef}
                  className='rss-read-scroller min-h-0 flex-1 overflow-y-auto overscroll-contain'
                >
                  {detailLoading && !detail ? (
                    <div
                      className={cn(
                        'mx-auto flex w-full flex-col gap-4 px-5 py-10 md:px-10 xl:px-14',
                        readWidthClass,
                      )}
                    >
                      <Skeleton className='h-4 w-28' />
                      <Skeleton className='h-8 w-4/5' />
                      <Skeleton className='h-4 w-44' />
                      <div className='mt-4 flex flex-col gap-3'>
                        <Skeleton className='h-4 w-full' />
                        <Skeleton className='h-4 w-11/12' />
                        <Skeleton className='h-4 w-5/6' />
                        <Skeleton className='mt-2 h-48 w-full rounded-xl' />
                        <Skeleton className='h-4 w-full' />
                        <Skeleton className='h-4 w-3/4' />
                      </div>
                    </div>
                  ) : detailError ? (
                    <div className='flex flex-col items-center gap-3 px-6 py-20 text-center text-sm text-muted-foreground'>
                      <p>{detailError}</p>
                      <Button
                        size='sm'
                        variant='outline'
                        onClick={() => onArticleChange(undefined)}
                      >
                        返回列表
                      </Button>
                    </div>
                  ) : detail ? (
                    <div
                      className={cn(
                        'mx-auto flex w-full items-start gap-10 px-5 py-8 md:px-10 md:py-10 xl:px-14',
                        readWidthClass,
                      )}
                    >
                      <article className='min-w-0 flex-1'>
                        <header className='pb-6'>
                          <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground'>
                            <Badge
                              variant='secondary'
                              className='border border-brand/20 bg-brand/10 font-medium text-brand'
                            >
                              {detail.feedTitle}
                            </Badge>
                            <time
                              dateTime={detail.publishedAt?.toISOString()}
                              className='tabular-nums'
                            >
                              {formatArticleDate(detail.publishedAt)}
                            </time>
                            {prepared && prepared.readingMinutes > 0 ? (
                              <>
                                <span aria-hidden='true' className='text-border'>
                                  ·
                                </span>
                                <span className='inline-flex items-center gap-1 tabular-nums'>
                                  <Clock className='size-3 text-muted-foreground/75' />约{' '}
                                  {prepared.readingMinutes} 分钟
                                  {prepared.wordCount >= 500
                                    ? `（${prepared.wordCount.toLocaleString('zh-CN')} 字）`
                                    : ''}
                                </span>
                              </>
                            ) : null}
                            {detailHost && detail.url ? (
                              <>
                                <span aria-hidden='true' className='text-border'>
                                  ·
                                </span>
                                <a
                                  href={detail.url}
                                  target='_blank'
                                  rel='noreferrer noopener'
                                  className='truncate transition-colors hover:text-brand'
                                >
                                  {detailHost}
                                </a>
                              </>
                            ) : null}
                          </div>
                          <h1 className='rss-article-title mt-3.5 text-2xl leading-[1.3] font-semibold wrap-anywhere text-foreground md:text-[30px]'>
                            {detail.title}
                          </h1>
                          <div
                            aria-hidden='true'
                            className='mt-6 h-px bg-gradient-to-r from-brand/45 via-border/75 to-transparent'
                          />
                        </header>

                        {detail.content ? (
                          <RssArticleContent
                            html={detail.content}
                            preparedHtml={prepared?.html}
                            title={detail.title}
                            baseUrl={detail.url || undefined}
                            fontSize={fontSize}
                          />
                        ) : (
                          <div className='mt-6 flex flex-col gap-4 rounded-xl border border-border/60 bg-muted/25 p-5 text-sm leading-7 text-muted-foreground'>
                            <p>{detail.summary || '这个订阅源未提供正文内容。'}</p>
                            {detail.url ? (
                              <div>
                                <a
                                  href={detail.url}
                                  target='_blank'
                                  rel='noreferrer noopener'
                                  className={buttonVariants({ size: 'sm', variant: 'outline' })}
                                >
                                  前往原站阅读全文
                                  <ExternalLink data-icon='inline-end' />
                                </a>
                              </div>
                            ) : null}
                          </div>
                        )}

                        {/* 文末上下篇导航 */}
                        {prevArticle || nextArticle ? (
                          <nav
                            aria-label='切换文章'
                            className='mt-14 grid gap-3 border-t border-border/60 pt-6 sm:grid-cols-2'
                          >
                            {prevArticle ? (
                              <button
                                type='button'
                                onClick={() => onArticleChange(prevArticle.id)}
                                className='group flex flex-col items-start gap-1 rounded-xl border border-border/60 bg-muted/20 p-4 text-left transition-colors hover:border-brand/35 hover:bg-muted/45'
                              >
                                <span className='inline-flex items-center gap-1 text-[11px] text-muted-foreground'>
                                  <ChevronLeft className='size-3.5' />
                                  上一篇
                                </span>
                                <span className='line-clamp-1 text-sm font-medium text-foreground/90 group-hover:text-brand'>
                                  {prevArticle.title}
                                </span>
                              </button>
                            ) : (
                              <div className='hidden sm:block' />
                            )}
                            {nextArticle ? (
                              <button
                                type='button'
                                onClick={() => onArticleChange(nextArticle.id)}
                                className='group flex flex-col items-end gap-1 rounded-xl border border-border/60 bg-muted/20 p-4 text-right transition-colors hover:border-brand/35 hover:bg-muted/45'
                              >
                                <span className='inline-flex items-center gap-1 text-[11px] text-muted-foreground'>
                                  下一篇
                                  <ChevronRight className='size-3.5' />
                                </span>
                                <span className='line-clamp-1 text-sm font-medium text-foreground/90 group-hover:text-brand'>
                                  {nextArticle.title}
                                </span>
                              </button>
                            ) : null}
                          </nav>
                        ) : null}
                      </article>

                      {/* 宽屏右侧粘性文章目录 */}
                      {showToc ? (
                        <aside
                          aria-label='文章目录'
                          className='sticky top-8 hidden w-52 shrink-0 self-start 2xl:block'
                        >
                          <div className='mb-2.5 flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-muted-foreground/75'>
                            <ListTree className='size-3.5' />
                            <span>目录</span>
                          </div>
                          <ul className='flex max-h-[calc(100dvh-12rem)] flex-col gap-0.5 overflow-y-auto border-l border-border/55'>
                            {headings.map((item) => {
                              const active = item.id === currentHeadingId
                              return (
                                <li key={item.id}>
                                  <button
                                    type='button'
                                    onClick={() => {
                                      const scroller = readerScrollerRef.current
                                      const target = scroller?.querySelector<HTMLElement>(
                                        `#${CSS.escape(item.id)}`,
                                      )
                                      if (!target) return
                                      setActiveHeadingId(item.id)
                                      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
                                    }}
                                    className={cn(
                                      '-ml-px block w-full truncate border-l-2 py-1 pr-2 text-left text-xs transition-colors',
                                      item.level === 3 ? 'pl-5' : 'pl-3',
                                      active
                                        ? 'border-brand font-medium text-foreground'
                                        : 'border-transparent text-muted-foreground/80 hover:border-border hover:text-foreground',
                                    )}
                                    title={item.text}
                                  >
                                    {item.text}
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        </aside>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <div className='flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center'>
                <div className='flex size-11 items-center justify-center rounded-2xl border border-border/60 bg-muted/40 text-muted-foreground'>
                  <BookOpen className='size-5' />
                </div>
                <div className='flex flex-col gap-1'>
                  <p className='text-sm font-medium text-foreground'>选择左侧一篇文章开始阅读</p>
                  <p className='text-xs text-muted-foreground'>
                    支持快捷键{' '}
                    <kbd className='rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px]'>
                      J
                    </kbd>{' '}
                    /{' '}
                    <kbd className='rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px]'>
                      K
                    </kbd>{' '}
                    切篇 ·{' '}
                    <kbd className='rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px]'>
                      F
                    </kbd>{' '}
                    专注模式
                  </p>
                </div>
                {visible[0] ? (
                  <Button
                    size='sm'
                    variant='outline'
                    className='mt-1'
                    onClick={() => onArticleChange(visible[0].id)}
                  >
                    阅读最新一篇
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 订阅源管理抽屉 */}
      <Sheet open={manageOpen} onOpenChange={setManageOpen}>
        <SheetContent side='right' className='flex flex-col sm:max-w-md'>
          <SheetHeader>
            <SheetTitle>订阅源管理</SheetTitle>
            <SheetDescription>
              添加 RSS / Atom 订阅地址，或单独刷新与管理已有订阅。
            </SheetDescription>
          </SheetHeader>
          <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6'>
            <form onSubmit={submitUrl} className='flex flex-col gap-2.5'>
              <div className='flex gap-2'>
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
                      <Plus data-icon='inline-start' />
                      订阅
                    </>
                  )}
                </Button>
              </div>
              {error ? (
                <p role='alert' className='text-xs text-destructive'>
                  {error}
                </p>
              ) : null}
            </form>

            {feeds.length > 0 ? (
              <div className='flex flex-col gap-2'>
                <div className='flex items-center justify-between text-xs text-muted-foreground'>
                  <span>已订阅</span>
                  <span className='tabular-nums'>{feeds.length} 个源</span>
                </div>
                <ul className='flex flex-col gap-1.5'>
                  {feeds.map((feed) => {
                    const host = hostnameOf(feed.siteUrl || feed.url)
                    return (
                      <li
                        key={feed.id}
                        className='flex items-center gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2.5'
                      >
                        <button
                          type='button'
                          className='flex min-w-0 flex-1 flex-col gap-0.5 text-left'
                          onClick={() => {
                            onFeedChange(feed.id)
                            setManageOpen(false)
                          }}
                        >
                          <span className='truncate text-sm font-medium text-foreground hover:text-brand'>
                            {feed.title}
                          </span>
                          <span className='truncate text-[11px] text-muted-foreground tabular-nums'>
                            {host ? `${host} · ` : ''}
                            {feed.articleCount} 篇
                            {feed.lastFetchedAt
                              ? ` · ${formatArticleDate(feed.lastFetchedAt)}`
                              : ''}
                          </span>
                        </button>
                        <Button
                          size='icon-xs'
                          variant='ghost'
                          aria-label={`刷新 ${feed.title}`}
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
                          disabled={removingId !== null}
                          className='text-muted-foreground hover:text-destructive'
                          onClick={() => setPendingDelete(feed)}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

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
