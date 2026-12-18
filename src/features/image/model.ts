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

export const imageFormats = ['png', 'jpeg'] as const
export type ImageFormat = (typeof imageFormats)[number]
export const imageBackgrounds = ['auto', 'transparent', 'opaque'] as const
export type ImageBackground = (typeof imageBackgrounds)[number]
/** 生图参数，页面表单、MCP 工具和方舟调用共用；字段名用驼峰，调接口时再转下划线。 */
export const generateOptionsSchema = z
  .object({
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

/** 官方建议中文 ≤300 字、英文 ≤600 词，接口没有硬上限，这里只防极端输入。 */
export const promptMax = 2000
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
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp|gif|avif)$/
export function imageContentType(key: string) {
  const ext = imageKey.exec(key)?.[1] as ImageExtension | undefined
  return ext ? imageMimeForExt(ext) : undefined
}

export function imageObjectKey(ownerId: string, key: string) {
  return `images/${encodeURIComponent(ownerId)}/${key}`
}
