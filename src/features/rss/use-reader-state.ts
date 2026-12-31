import { useServerFn } from '@tanstack/react-start'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { listRss, markRssRead, updateRssArticle } from './functions'
import {
  countIndex,
  scopeKey,
  type RssArticleStateResult,
  type RssArticleSummary,
  type RssFeedCounts,
  type RssReaderPage,
  type RssScope,
} from './model'
import { markedRead, matchesView } from './view'

/** 路由加载器给的一页列表，外加它所属范围的键。 */
export type RssSource = RssReaderPage & { key: string }

type ArticleState = Pick<RssArticleSummary, 'readAt' | 'starredAt'>

/** 「加载更多」取回的后续分页。key 记录它们属于哪个范围，换了订阅源或视图就不能再用。 */
type ExtraPages = { key: string; articles: RssArticleSummary[][]; nextCursor: string | null }

export type ReaderState = ReturnType<typeof useReaderState>

export function useReaderState(
  source: RssSource,
  scope: RssScope,
  active?: RssArticleSummary | null,
  /** 服务端确认了新的未读、收藏数之后调用，页面外层（比如侧栏）据此更新。 */
  onCountsChange?: (feeds: RssFeedCounts[]) => void,
) {
  const fetchPage = useServerFn(listRss)
  const sendState = useServerFn(updateRssArticle)
  const sendMarkRead = useServerFn(markRssRead)

  // 服务端确认过的最新状态。路由每次切换都会让加载器在后台重新取数，
  // 取回的可能比刚做的修改还旧，所以这里不跟着加载器的数据重置，只在手动刷新等操作之后清空。
  const [articleState, setArticleState] = useState(() => new Map<string, ArticleState>())
  const [feedStats, setFeedStats] = useState(() => new Map<string, RssFeedCounts>())
  const [pages, setPages] = useState<ExtraPages | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState('')

  // 同一篇文章的修改排队执行；「加载更多」同一时刻只跑一个
  const queues = useRef(new Map<string, Promise<unknown>>())
  const loading = useRef(false)

  const key = scopeKey(scope)

  const feeds = useMemo(
    () =>
      source.feeds.map((feed) => ({
        ...feed,
        ...feedStats.get(feed.id),
      })),
    [feedStats, source.feeds],
  )

  // 加载器的数据可能还是上一个范围的（切换订阅源或视图后，新数据在后台取回之前），
  // 所以按当前范围再筛一遍。正在阅读的那篇永远保留，否则在「未读」里读完一篇它就从列表里消失了。
  const scoped = useMemo(() => {
    const list = source.articles.filter(
      (article) =>
        (!scope.feedId || article.feedId === scope.feedId || article.id === active?.id) &&
        matchesView(article, scope.view, active?.id),
    )
    // 正在读的那篇不在这份列表里（比如从工作台直接打开）时补到最前面，上一篇、下一篇才有落点
    return active && !list.some((article) => article.id === active.id) ? [active, ...list] : list
  }, [active, scope.feedId, scope.view, source.articles])

  const extra = pages?.key === key && source.key === key ? pages : null
  const articles = useMemo(() => {
    // 加载器的数据和后续分页按 id 去重；文章的已读、收藏以服务端确认过的状态为准
    const merged: RssArticleSummary[] = []
    const seen = new Set<string>()
    for (const list of [scoped, ...(extra?.articles ?? [])]) {
      for (const article of list) {
        if (seen.has(article.id)) continue
        seen.add(article.id)
        const state = articleState.get(article.id)
        merged.push(state ? { ...article, ...state } : article)
      }
    }
    return merged
  }, [articleState, extra, scoped])

  const nextCursor = extra ? extra.nextCursor : source.key === key ? source.nextCursor : null

  // 供回调读取的最新值
  const latest = useRef({ articles, nextCursor })
  useEffect(() => {
    latest.current = { articles, nextCursor }
  }, [articles, nextCursor])

  // 发出请求时的范围，用来丢弃「加载更多」中途换了订阅源或视图之后才返回的那一页
  const requestedKey = useRef(key)
  useEffect(() => {
    requestedKey.current = key
  }, [key])

  const loadMore = useCallback(async (): Promise<RssReaderPage | null> => {
    if (loading.current) return null
    const cursor = latest.current.nextCursor
    if (!cursor) return null
    loading.current = true
    setLoadingMore(true)
    setLoadError('')
    try {
      const page = await fetchPage({ data: { feed: scope.feedId, view: scope.view, cursor } })
      if (requestedKey.current !== key) return null
      setPages((prev) => {
        // 接在这次请求所基于的那串分页后面；中途被重置过就只留新的一页
        const base = prev?.key === key && prev.nextCursor === cursor ? prev : { key, articles: [] }
        return { ...base, articles: [...base.articles, page.articles], nextCursor: page.nextCursor }
      })
      return page
    } catch (cause) {
      if (requestedKey.current === key) {
        setLoadError(cause instanceof Error && cause.message ? cause.message : '加载失败，请重试')
      }
      return null
    } finally {
      loading.current = false
      setLoadingMore(false)
    }
  }, [fetchPage, key, scope.feedId, scope.view])

  const applyState = useCallback(
    (result: RssArticleStateResult) => {
      setArticleState((prev) => {
        const next = new Map(prev)
        next.set(result.id, { readAt: result.readAt, starredAt: result.starredAt })
        return next
      })
      setFeedStats(countIndex(result.feeds))
      onCountsChange?.(result.feeds)
    },
    [onCountsChange],
  )

  const updateState = useCallback(
    (input: { id: string; read?: boolean; starred?: boolean }) => {
      // 同一篇文章的修改按发出的顺序执行，否则页面状态可能和服务端对不上
      const previous = queues.current.get(input.id) ?? Promise.resolve()
      const next = previous
        .catch(() => undefined)
        .then(() => sendState({ data: input }))
        .then((result) => {
          applyState(result)
          return result
        })
      queues.current.set(input.id, next)
      void next
        .catch(() => undefined)
        .finally(() => {
          if (queues.current.get(input.id) === next) queues.current.delete(input.id)
        })
      return next
    },
    [applyState, sendState],
  )

  const markAllRead = useCallback(async () => {
    const result = await sendMarkRead({ data: { feed: scope.feedId } })
    // 各订阅源的未读数以服务端返回的为准；列表里已加载的文章直接当作已读
    const marks = markedRead(latest.current.articles, scope.feedId, new Date())
    setArticleState((prev) => new Map([...prev, ...marks]))
    setFeedStats(countIndex(result.feeds))
    onCountsChange?.(result.feeds)
    return result.updated
  }, [onCountsChange, scope.feedId, sendMarkRead])

  /** 手动刷新、增删订阅源之后调用：丢掉本地的状态和分页，一切以新取回的数据为准。 */
  const reset = useCallback(() => {
    setArticleState(new Map())
    setFeedStats(new Map())
    setPages(null)
    setLoadError('')
  }, [])

  return {
    feeds,
    articles,
    nextCursor,
    loadingMore,
    loadError,
    loadMore,
    updateState,
    applyState,
    markAllRead,
    reset,
  }
}
