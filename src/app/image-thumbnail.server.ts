import { imageKeyUuid, imageObjectKey, imageThumbnailObjectKey } from '~/features/image/model'
import { getImageBucket } from '~/lib/storage.server'
import { renderThumbnail, thumbnailContentType } from '~/lib/thumbnail.server'

import { imageNotFound, privateImageOwner, privateImageResponse } from './private-image.server'

/**
 * 缩略图访问路径与原图共用 key。缩略图在生图时生成；缺失时（历史图片或当时生成失败）
 * 用原图现做一份并落盘，之后直接命中对象存储。原图存在才能生成，否则同样 404。
 */
export async function serveImageThumbnail(request: Request, key: string) {
  const uuid = imageKeyUuid(key)
  if (!uuid) return imageNotFound()
  const ownerId = await privateImageOwner(request)
  if (!ownerId) return imageNotFound()
  const bucket = getImageBucket()
  if (!bucket) return imageNotFound()
  const thumbnailKey = imageThumbnailObjectKey(ownerId, uuid)
  const thumbnail = await bucket.get(thumbnailKey)
  if (thumbnail) return privateImageResponse(thumbnail.body, thumbnailContentType)

  const original = await bucket.get(imageObjectKey(ownerId, key))
  if (!original) return imageNotFound()
  try {
    const bytes = await renderThumbnail(original.body)
    if (!bytes) return imageNotFound()
    await bucket.put(thumbnailKey, bytes, {
      httpMetadata: { contentType: thumbnailContentType },
    })
    return privateImageResponse(bytes, thumbnailContentType)
  } catch (error) {
    console.warn('补生成缩略图失败', key, error)
    return imageNotFound()
  }
}
