import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'

const feedUrlSchema = z
  .string()
  .trim()
  .min(1, '请填写订阅地址')
  .max(2048, '订阅地址过长')
  .refine((value) => /^https?:\/\//i.test(value), '订阅地址需要以 http(s):// 开头')

const idInput = z.object({ id: z.string().min(1) })

export const listRss = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context: { db, ownerId } }) => {
    const { loadReader } = await import('./store.server')
    return loadReader(db, ownerId)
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
