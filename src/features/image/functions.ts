import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'

import { generateOptionsSchema, referenceImageLimit, referenceImageSchema } from './model'

const generateInput = generateOptionsSchema.extend({
  prompt: z.string().trim().min(1, '请填写画面描述'),
  images: z
    .array(referenceImageSchema)
    .max(referenceImageLimit, `参考图最多 ${referenceImageLimit} 张`)
    .default([]),
})

const idInput = z.object({ id: z.string().min(1) })

export const listImages = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context: { db, ownerId } }) => {
    const { loadGallery } = await import('./gallery.server')
    return loadGallery(db, ownerId)
  })

export const getReuseImage = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { loadReuseImage } = await import('./gallery.server')
    return loadReuseImage(db, ownerId, data.id)
  })

export const getStudio = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context: { db, ownerId } }) => {
    const [{ countGallery }, { resolveApiKeys }] = await Promise.all([
      import('./gallery.server'),
      import('~/lib/api-keys.server'),
    ])
    const [imageCount, keys] = await Promise.all([countGallery(db, ownerId), resolveApiKeys(db)])
    return {
      imageCount,
      providers: {
        ark: Boolean(keys.ark_api_key),
        bailian: Boolean(keys.bailian_api_key),
        openrouter: Boolean(keys.openrouter_api_key),
        apimart: Boolean(keys.apimart_api_key),
      },
    }
  })

export type GeneratedImage = Awaited<ReturnType<typeof listImages>>[number]

export const generateImage = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const parsed = generateInput.safeParse(data)
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? '生成参数不合法')
    return parsed.data
  })
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { createImage } = await import('./store.server')
    const { records, warning } = await createImage(db, ownerId, data)
    return { records, warning }
  })

export const deleteImage = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { removeImage } = await import('./store.server')
    await removeImage(db, ownerId, data.id)
    return {}
  })
