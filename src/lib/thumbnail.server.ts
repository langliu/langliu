import { getImageTransformer } from './storage.server'

/** 缩略图统一存 WebP，与原图格式无关。 */
export const thumbnailContentType = 'image/webp'
/** 缩略图长边像素：历史网格最宽一列约 350px，2x 屏下也够清晰。 */
const thumbnailEdge = 800
const thumbnailQuality = 80

/**
 * 用 Images 绑定把原图流等比缩成 WebP 缩略图（只缩不放大）；未配置绑定时返回 null。
 * 每次调用计一次转换，调用方应把结果存起来复用。
 */
export async function renderThumbnail(source: ReadableStream): Promise<ArrayBuffer | null> {
  const transformer = getImageTransformer()
  if (!transformer) return null
  const result = await transformer
    .input(source)
    .transform({ width: thumbnailEdge, height: thumbnailEdge, fit: 'scale-down' })
    .output({ format: 'image/webp', quality: thumbnailQuality })
  return new Response(await result.image()).arrayBuffer()
}
