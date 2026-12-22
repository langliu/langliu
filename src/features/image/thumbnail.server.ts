import { getImageBucket } from '~/lib/storage.server'
import { renderThumbnail, thumbnailContentType } from '~/lib/thumbnail.server'

import { imageKeyUuid, imageThumbnailObjectKey } from './model'

/**
 * 生图后立即生成缩略图并落盘，历史页只加载缩略图、放大时才取原图。
 * 失败只记日志：不影响已付费生成的原图，历史页首次访问缩略图时会再补生成。
 */
export async function storeThumbnail(ownerId: string, key: string, source: ReadableStream) {
  const uuid = imageKeyUuid(key)
  const bucket = getImageBucket()
  if (!uuid || !bucket) return
  try {
    const bytes = await renderThumbnail(source)
    if (bytes) {
      await bucket.put(imageThumbnailObjectKey(ownerId, uuid), bytes, {
        httpMetadata: { contentType: thumbnailContentType },
      })
    }
  } catch (error) {
    console.warn('生成缩略图失败', key, error)
  }
}
