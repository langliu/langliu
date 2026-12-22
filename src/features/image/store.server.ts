import { generatedImage } from '@schema'
import { and, desc, eq } from 'drizzle-orm'

import { resolveApiKeys } from '~/lib/api-keys.server'
import type { Database } from '~/lib/db.server'
import { imageExtensionFromBytes, imageMimeForExt } from '~/lib/image-format'
import { getImageBucket } from '~/lib/storage.server'

import { generateWithBailian } from './bailian.server'
import {
  imageKeyUuid,
  imageObjectKey,
  imageModels,
  imageThumbnailObjectKey,
  type GenerateOptions,
} from './model'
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

export async function createImage(
  db: Database,
  ownerId: string,
  input: GenerateOptions & { prompt: string; images?: string[] },
) {
  const bucket = getImageBucket()
  if (!bucket) throw new Error('图片存储未配置。')
  const { provider } = imageModels[input.model]
  const keys = await resolveApiKeys(db)
  const apiKey = provider === 'bailian' ? keys.bailian_api_key : keys.ark_api_key
  if (!apiKey) {
    throw new Error(
      provider === 'bailian'
        ? '未配置阿里百炼 API Key，请到设置页填写。'
        : '未配置火山方舟 API Key，请到设置页填写。',
    )
  }
  const { bytes, resolution } =
    provider === 'bailian'
      ? await generateWithBailian({ ...input, apiKey })
      : await generateWithSeedream({ ...input, apiKey })
  const ext = imageExtensionFromBytes(bytes)
  if (!ext) throw new Error('生图服务返回了无法识别的图片数据。')
  const id = `${crypto.randomUUID()}.${ext}`
  await bucket.put(imageObjectKey(ownerId, id), bytes, {
    httpMetadata: { contentType: imageMimeForExt(ext) },
  })
  await storeThumbnail(ownerId, id, new Blob([bytes]).stream())
  const [record] = await db
    .insert(generatedImage)
    .values({
      id,
      ownerId,
      prompt: input.prompt,
      size: input.size,
      resolution: resolution ?? '',
      model: input.model,
      createdAt: new Date(),
    })
    .returning()
  return { record, bytes, contentType: imageMimeForExt(ext) }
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
