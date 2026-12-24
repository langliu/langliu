import { z } from 'zod'

import { imageMimeForExt, type ImageExtension } from '~/lib/image-format'

export const seedreamModel = 'doubao-seedream-5-5-261028'
export const imageSizes = ['1K', '1.5K', '2K'] as const
export type ImageSize = (typeof imageSizes)[number]
/** 接口默认档位，官方推荐。 */
export const defaultImageSize: ImageSize = '2K'

export const imageRatios = [
  'auto',
  '1:1',
  '4:3',
  '3:4',
  '16:9',
  '9:16',
  '3:2',
  '2:3',
  '21:9',
] as const
export type ImageRatio = (typeof imageRatios)[number]

// 方舟的档位和像素尺寸互斥；固定比例时使用官方推荐的像素值。
export const imageDimensions = {
  auto: { '1K': '1K', '1.5K': '1.5K', '2K': '2K' },
  '1:1': { '1K': '1024x1024', '1.5K': '1536x1536', '2K': '2048x2048' },
  '4:3': { '1K': '1152x864', '1.5K': '1792x1344', '2K': '2368x1776' },
  '3:4': { '1K': '864x1152', '1.5K': '1344x1792', '2K': '1776x2368' },
  '16:9': { '1K': '1424x800', '1.5K': '2048x1152', '2K': '2816x1584' },
  '9:16': { '1K': '800x1424', '1.5K': '1152x2048', '2K': '1584x2816' },
  '3:2': { '1K': '1248x832', '1.5K': '1872x1248', '2K': '2496x1664' },
  '2:3': { '1K': '832x1248', '1.5K': '1248x1872', '2K': '1664x2496' },
  '21:9': { '1K': '1568x672', '1.5K': '2352x1008', '2K': '3136x1344' },
} satisfies Record<ImageRatio, Record<ImageSize, string>>

/** qwen-image-3.0-pro：总像素 512²–2048²，不传 size 时由模型自动推荐 */
const bailianSizeBudget: Record<ImageSize, number> = {
  '1K': 1024 * 1024,
  '1.5K': 1536 * 1536,
  '2K': 2048 * 2048,
}

/** 按比例把面积对齐到所选分辨率档位，边长取 8 的倍数并保持不超过预算 */
export function bailianImageSize(ratio: ImageRatio, size: ImageSize = '2K') {
  const [w, h] = ratio === 'auto' ? [1, 1] : ratio.split(':').map(Number)
  if (!w || !h) return null
  const scale = Math.sqrt(bailianSizeBudget[size] / (w * h))
  const snap = (value: number) => Math.max(8, Math.round(value / 8) * 8)
  let width = snap(w * scale)
  let height = snap(h * scale)
  const budget = bailianSizeBudget[size]
  while (width * height > budget) {
    if (width >= height) width -= 8
    else height -= 8
  }
  return `${width}*${height}`
}

export const imageFormats = ['png', 'jpeg'] as const
export type ImageFormat = (typeof imageFormats)[number]
export const imageBackgrounds = ['auto', 'transparent', 'opaque'] as const
export type ImageBackground = (typeof imageBackgrounds)[number]

export const imageModelIds = [
  'seedream-5-5',
  'meta/muse-image-2',
  'qwen-image-3.0-pro',
  'wan2.7-image',
  'wan2.7-image-pro',
] as const
export type ImageModelId = (typeof imageModelIds)[number]
export const imageModels: Record<
  ImageModelId,
  { provider: 'ark' | 'bailian' | 'openrouter'; label: string }
> = {
  'seedream-5-5': { provider: 'ark', label: 'Seedream 5.5' },
  'meta/muse-image-2': { provider: 'openrouter', label: 'Muse Image 2' },
  'qwen-image-3.0-pro': { provider: 'bailian', label: '千问图像 3.0 Pro' },
  'wan2.7-image': { provider: 'bailian', label: '万相 2.7' },
  'wan2.7-image-pro': { provider: 'bailian', label: '万相 2.7 Pro' },
}
/** 历史记录里存过方舟原始模型 id，展示时映射回统一标签。 */
export function imageModelLabel(model: string) {
  if (model === seedreamModel) return imageModels['seedream-5-5'].label
  return imageModels[model as ImageModelId]?.label ?? model
}

/** 生图参数，页面表单、MCP 工具和生图接口共用；字段名用驼峰，调接口时再转下划线。 */
export const generateOptionsSchema = z
  .object({
    model: z.enum(imageModelIds).default('seedream-5-5'),
    aspectRatio: z.enum(imageRatios).default('auto'),
    size: z.enum(imageSizes).default(defaultImageSize),
    outputFormat: z.enum(imageFormats).default('png'),
    background: z.enum(imageBackgrounds).default('auto'),
    // 方舟默认打“AI 生成”水印，这里默认关
    watermark: z.boolean().default(false),
  })
  .refine((options) => !(options.outputFormat === 'jpeg' && options.background === 'transparent'), {
    message: '透明背景只能输出 png',
    path: ['background'],
  })
export type GenerateOptions = z.infer<typeof generateOptionsSchema>

export const referenceImageLimit = 10
export const referenceImageMaxBytes = 5 * 1024 * 1024
export const referenceImageAccept = 'image/png,image/jpeg,image/webp,image/gif'

/** 参考图：本地文件读成的 data URL，或公网 http(s) 链接，由方舟自行下载。 */
export const referenceImageSchema = z
  .string()
  .refine(
    (value) =>
      (value.length <= Math.ceil((referenceImageMaxBytes * 4) / 3) + 64 &&
        /^data:image\/(?:png|jpeg|webp|gif);base64,/.test(value)) ||
      /^https?:\/\/\S+$/i.test(value),
    `参考图需要是不超过 ${referenceImageMaxBytes / 1024 / 1024} MB 的 PNG/JPG/WebP/GIF 或 http(s) 链接`,
  )

const imageKey =
  /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(png|jpg|webp|gif|avif)$/
/** 原图 key（<uuid>.<ext>）里的 uuid；非法 key 返回 undefined。 */
export function imageKeyUuid(key: string) {
  return imageKey.exec(key)?.[1]
}
export function imageContentType(key: string) {
  const ext = imageKey.exec(key)?.[2] as ImageExtension | undefined
  return ext ? imageMimeForExt(ext) : undefined
}

export function imageUrl(key: string) {
  return `/images/${key}`
}

/** 缩略图访问路径：与原图共用同一个 key，服务端据此找到原图并生成 WebP 缩略图。 */
export function imageThumbnailUrl(key: string) {
  return `/image-thumbnails/${key}`
}

export function imageObjectKey(ownerId: string, key: string) {
  return `images/${encodeURIComponent(ownerId)}/${key}`
}

/** 缩略图对象 key：统一存 WebP，放在原图同级的 thumbs/ 目录下。 */
export function imageThumbnailObjectKey(ownerId: string, uuid: string) {
  return `images/${encodeURIComponent(ownerId)}/thumbs/${uuid}.webp`
}
