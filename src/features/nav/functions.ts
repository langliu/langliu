import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'

import { categoryName, linkInput } from './inputs'

export const getNavBoard = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { loadBoard } = await import('./store.server')
    return loadBoard(context.db)
  })

export const createCategory = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ name: categoryName }))
  .handler(async ({ context, data }) => {
    const { insertCategory } = await import('./store.server')
    await insertCategory(context.db, data.name)
    return { ok: true as const }
  })

export const createSubcategory = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ categoryId: z.string().min(1), name: categoryName }))
  .handler(async ({ context, data }) => {
    const { insertSubcategory } = await import('./store.server')
    await insertSubcategory(context.db, data.categoryId, data.name)
    return { ok: true as const }
  })

export const createLink = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(linkInput)
  .handler(async ({ context, data }) => {
    const { insertLink } = await import('./store.server')
    await insertLink(context.db, data)
    return { ok: true as const }
  })

export const updateLink = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(linkInput.extend({ id: z.string().min(1) }))
  .handler(async ({ context, data: { id, ...fields } }) => {
    const { editLink } = await import('./store.server')
    await editLink(context.db, id, fields)
    return { ok: true as const }
  })

export const deleteLink = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ context, data }) => {
    const { removeLink } = await import('./store.server')
    await removeLink(context.db, data.id)
    return { ok: true as const }
  })
