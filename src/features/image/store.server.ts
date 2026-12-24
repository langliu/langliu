import { Buffer } from 'node:buffer'

import { generatedImage } from '@schema'
import { and, desc, eq } from 'drizzle-orm'

import { resolveApiKeys } from '~/lib/api-keys.server'
import type { Database } from '~/lib/db.server'
import { imageExtensionFromBytes, imageMimeForExt } from '~/lib/image-format'
import { getImageBucket } from '~/lib/storage.server'

import { generateWithApimart } from './apimart.server'
import { generateWithBailian } from './bailian.server'
import {
  generateOptionsSchema,
  imageKeyUuid,
  imageObjectKey,
  imageModels,
  validateImageOptions,
  imageThumbnailObjectKey,
  type GenerateOptions,
} from './model'
import { generateWithOpenRouter } from './openrouter.server'
import { generateWithSeedream } from './seedream.server'
import { storeThumbnail } from './thumbnail.server'

const LIST_LIMIT = 200

export function loadGallery(db: Database, ownerId: string) {
  return db
    .select()
    .from(generatedImage)
    .where(eq(generatedImage.ownerId, ownerId))
    .orderBy(desc(generatedImage.createdAt))
    .limit(LIST_LIMIT)
}

type ImageResult = { url?: string; b64_json?: string; resolution?: string }

async function readImage(result: ImageResult) {
  if (result.b64_json) return Buffer.from(result.b64_json, 'base64')
  if (!result.url?.startsWith('https://')) throw new Error('生图服务未返回有效的图片地址。')
  const image = await fetch(result.url)
  if (!image.ok) throw new Error('下载生成结果失败。')
  return new Uint8Array(await image.arrayBuffer())
}

export async function createImage(
  db: Database,
  ownerId: string,
  input: GenerateOptions & { prompt: string; images?: string[] },
) {
  validateImageOptions(input, input.images?.length ?? 0)
  const bucket = getImageBucket()
  if (!bucket) throw new Error('图片存储未配置。')
  const { provider, autoSizeWithRatio } = imageModels[input.model]
  const keys = await resolveApiKeys(db)
  const generate = {
    ark: generateWithSeedream,
    bailian: generateWithBailian,
    openrouter: generateWithOpenRouter,
    apimart: generateWithApimart,
  }[provider]
  const options = generateOptionsSchema.parse(input)
  options.outputFormat ??= imageModels[input.model].formats[0] ?? 'png'
  const results: ImageResult[] = await generate({
    ...options,
    prompt: input.prompt,
    images: input.images,
    apiKey: keys[`${provider}_api_key`] ?? '',
  })
  const count = options.count ?? 1
  const batchId = count > 1 ? crypto.randomUUID() : null
  const size = options.width
    ? `${options.width}x${options.height}`
    : autoSizeWithRatio && options.aspectRatio === 'auto'
      ? '自动'
      : options.size
  const records: (typeof generatedImage.$inferSelect)[] = []
  let preview: { bytes: Uint8Array; contentType: string } | undefined
  let failure: unknown
  // 逐张下载和落库，避免同时持有多张大图；MCP 只内联第一张。
  for (const result of results.slice(0, count)) {
    try {
      const bytes = await readImage(result)
      const ext = imageExtensionFromBytes(bytes)
      if (!ext) throw new Error('生图服务返回了无法识别的图片数据。')
      const contentType = imageMimeForExt(ext)
      const id = `${crypto.randomUUID()}.${ext}`
      const key = imageObjectKey(ownerId, id)
      await bucket.put(key, bytes, { httpMetadata: { contentType } })
      try {
        const [record] = await db
          .insert(generatedImage)
          .values({
            id,
            ownerId,
            prompt: input.prompt,
            options,
            batchId,
            size,
            resolution: result.resolution ?? '',
            model: input.model,
            createdAt: new Date(),
          })
          .returning()
        records.push(record)
      } catch (error) {
        await bucket.delete(key)
        throw error
      }
      preview ??= { bytes, contentType }
      await storeThumbnail(ownerId, id, new Blob([bytes]).stream())
    } catch (error) {
      failure = error
    }
  }
  if (!preview) throw failure ?? new Error('生图服务没有返回图片。')
  const warning =
    failure || (!options.group && records.length < count)
      ? `本次仅保存了 ${records.length}/${count} 张图片，部分结果未返回或保存失败。`
      : undefined
  return { records, warning, preview }
}

export async function removeImage(db: Database, ownerId: string, id: string) {
  const [deleted] = await db
    .delete(generatedImage)
    .where(and(eq(generatedImage.id, id), eq(generatedImage.ownerId, ownerId)))
    .returning({ id: generatedImage.id })
  if (!deleted) throw new Error('图片不存在或已被删除')
  const bucket = getImageBucket()
  const uuid = imageKeyUuid(id)
  if (bucket && uuid) {
    await Promise.all([
      bucket.delete(imageObjectKey(ownerId, id)),
      bucket.delete(imageThumbnailObjectKey(ownerId, uuid)),
    ])
  }
}
