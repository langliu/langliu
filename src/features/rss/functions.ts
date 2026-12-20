import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'

import { RSS_VIEWS } from './model'

const feedUrlSchema = z
  .string()
  .trim()
  .min(1, '请填写订阅地址')
  .max(2048, '订阅地址过长')
  .refine((value) => /^https?:\/\//i.test(value), '订阅地址需要以 http(s):// 开头')

const idInput = z.object({ id: z.string().min(1) })

// 不限订阅源、全部文章时三项都可以不传
const listInput = z.object({
  feed: z.string().trim().min(1).max(200).optional(),
  view: z.enum(RSS_VIEWS).optional(),
  cursor: z.string().min(1).max(1024).optional(),
})

const articleStateInput = z
  .object({
    id: z.string().min(1, '缺少文章标识'),
    read: z.boolean().optional(),
    starred: z.boolean().optional(),
  })
  .refine((value) => value.read !== undefined || value.starred !== undefined, {
    message: '没有要修改的状态',
  })

export const listRss = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator((data: { feed?: unknown; view?: unknown; cursor?: unknown } | undefined) =>
    listInput.parse(data ?? {}),
  )
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { loadReaderPage } = await import('./store.server')
    return loadReaderPage(db, ownerId, { feedId: data.feed, view: data.view ?? 'all' }, data.cursor)
  })

export const addRssFeed = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: { url?: string }) => feedUrlSchema.parse(data?.url ?? ''))
  .handler(async ({ context: { db, ownerId }, data: url }) => {
    const { createRssFeed } = await import('./sync.server')
    return createRssFeed(db, ownerId, url)
  })

export const refreshRssFeed = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { syncOwnedFeed } = await import('./sync.server')
    return { imported: await syncOwnedFeed(db, ownerId, data.id) }
  })

export const refreshAllRss = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .handler(async ({ context: { db, ownerId } }) => {
    const { syncOwnedFeeds } = await import('./sync.server')
    return syncOwnedFeeds(db, ownerId)
  })

export const removeRssFeed = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { removeFeed } = await import('./store.server')
    await removeFeed(db, ownerId, data.id)
    return {}
  })

export const getRssArticle = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { loadArticle } = await import('./store.server')
    return loadArticle(db, ownerId, data.id)
  })

/** 把一篇文章标为已读或未读、收藏或取消收藏。 */
export const updateRssArticle = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(articleStateInput)
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { setArticleState } = await import('./store.server')
    return setArticleState(db, ownerId, data)
  })

/** 把当前范围（某个订阅源，或全部订阅）里的未读文章全部标为已读。 */
export const markRssRead = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ feed: z.string().trim().min(1).max(200).optional() }))
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { markScopeRead } = await import('./store.server')
    return markScopeRead(db, ownerId, data.feed)
  })
