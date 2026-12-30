import { z } from 'zod'

import { imageMimeForExt, type ImageExtension } from '../../lib/image-format'

export const seedreamModel = 'doubao-seedream-5-5-261028'
export const seedreamSizes = ['1K', '1.5K', '2K'] as const
export const imageSizes = ['512', '768', ...seedreamSizes, '2.5K', '3.5K', '4K'] as const
export type ImageSize = (typeof imageSizes)[number]
/** 接口默认档位，官方推荐。 */
export const defaultImageSize: ImageSize = '2K'

export const seedreamRatios = [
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
export const imageRatios = [
  ...seedreamRatios,
  '4:5',
  '5:4',
  '1:2',
  '2:1',
  '1:3',
  '3:1',
  '1:4',
  '4:1',
  '2.35:1',
  '5:2',
  '5:7',
  '7:5',
  '9:19.5',
  '19.5:9',
  '9:20',
  '20:9',
  '9:21',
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
} satisfies Record<(typeof seedreamRatios)[number], Record<(typeof seedreamSizes)[number], string>>

export function seedreamDimensions(ratio: ImageRatio, size: ImageSize) {
  const preset = seedreamRatios.find((item) => item === ratio)
  const tier = seedreamSizes.find((item) => item === size)
  return preset && tier ? imageDimensions[preset][tier] : undefined
}

const bailianSizeBudget: Partial<Record<ImageSize, number>> = {
  '1K': 1024 ** 2,
  '1.5K': 1536 ** 2,
  '2K': 2048 ** 2,
  '4K': 4096 ** 2,
}

/** 按比例把面积对齐到所选分辨率档位，边长取 8 的倍数并保持不超过预算 */
export function bailianImageSize(ratio: ImageRatio, size: ImageSize = '2K') {
  const [w, h] = ratio === 'auto' ? [1, 1] : ratio.split(':').map(Number)
  const budget = bailianSizeBudget[size]
  if (!w || !h || !budget) return null
  const scale = Math.sqrt(budget / (w * h))
  const snap = (value: number) => Math.max(8, Math.round(value / 8) * 8)
  let width = snap(w * scale)
  let height = snap(h * scale)
  while (width * height > budget) {
    if (width >= height) width -= 8
    else height -= 8
  }
  return `${width}*${height}`
}

export const imageFormats = ['png', 'jpeg', 'webp'] as const
export type ImageFormat = (typeof imageFormats)[number]
export const imageBackgrounds = ['auto', 'transparent', 'opaque'] as const
export type ImageBackground = (typeof imageBackgrounds)[number]

const imageQualities = ['auto', 'low', 'medium'] as const
export type ImageQuality = (typeof imageQualities)[number]

export const imageModelIds = [
  'seedream-5-5',
  'meta/muse-image-2',
  'muse-image-2-ext',
  'x-ai/grok-imagine-image-2.0',
  'microsoft/mai-image-2.7',
  'qwen-image-3.0-pro',
  'wan2.7-image',
  'wan2.7-image-pro',
] as const
export type ImageModelId = (typeof imageModelIds)[number]
type ImageModel = {
  provider: 'ark' | 'bailian' | 'openrouter' | 'apimart'
  label: string
  ratios: readonly ImageRatio[]
  sizes: readonly ImageSize[]
  /** 是否向接口传分辨率；MAI-Image-2.7 仅按比例出图。 */
  resolution?: boolean
  editSizes?: readonly ImageSize[]
  autoSizeWithRatio?: boolean
  formats: readonly ImageFormat[]
  qualities?: readonly ImageQuality[]
  backgrounds: readonly ImageBackground[]
  watermark: boolean
  maxReferences: number
  maxCount?: number
  maxGroup?: number
  negativePrompt?: boolean
  maxSeed?: number
  promptExtend?: boolean
  customSize?: { minPixels: number; maxPixels: number; maxRatio: number; alignment?: number }
  estimatePrice?: (options: GenerateOptions, referenceCount: number) => string
}

const bailian = {
  provider: 'bailian',
  maxSeed: 2147483647,
  ratios: seedreamRatios,
  formats: ['png'],
  backgrounds: [],
  watermark: true,
} as const
const wan = {
  ...bailian,
  maxReferences: 9,
  sizes: ['1K', '2K'],
  maxCount: 4,
  maxGroup: 12,
  customSize: { minPixels: 768 ** 2, maxPixels: 2048 ** 2, maxRatio: 8 },
} as const

export const imageModels: Record<ImageModelId, ImageModel> = {
  'seedream-5-5': {
    provider: 'ark',
    label: 'Seedream 5.5',
    customSize: { minPixels: 921600, maxPixels: 8294400, maxRatio: 16 },
    ratios: seedreamRatios,
    sizes: seedreamSizes,
    formats: ['png', 'jpeg'],
    backgrounds: imageBackgrounds,
    watermark: true,
    maxReferences: 10,
  },
  'muse-image-2-ext': {
    provider: 'apimart',
    label: 'Muse Image 2.0 Ext · APIMart',
    ratios: imageRatios.filter((ratio) => !ratio.includes('.')),
    sizes: ['1K', '2K'],
    formats: ['webp'],
    backgrounds: [],
    watermark: false,
    maxReferences: 10,
    customSize: { minPixels: 262144, maxPixels: 4608000, maxRatio: 4, alignment: 16 },
  },
  'meta/muse-image-2': {
    provider: 'openrouter',
    label: 'Muse Image 2',
    maxCount: 10,
    estimatePrice: ({ count = 1 }) => `$${(count / 100).toFixed(2)}`,
    ratios: imageRatios,
    sizes: imageSizes,
    formats: imageFormats,
    backgrounds: [],
    watermark: false,
    maxReferences: 10,
  },
  'x-ai/grok-imagine-image-2.0': {
    provider: 'openrouter',
    label: 'Grok Imagine Image 2.0',
    maxCount: 10,
    ratios: [...seedreamRatios, '1:2', '2:1', '5:2', '9:19.5', '19.5:9', '9:20', '20:9'],
    sizes: ['1K', '2K'],
    qualities: imageQualities,
    estimatePrice: grokImagePrice,
    formats: [],
    backgrounds: [],
    watermark: false,
    maxReferences: 5,
  },
  'microsoft/mai-image-2.7': {
    provider: 'openrouter',
    label: 'MAI-Image-2.7',
    ratios: ['auto', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3'],
    sizes: ['2K'],
    resolution: false,
    formats: [],
    backgrounds: imageBackgrounds,
    watermark: false,
    maxReferences: 5,
  },
  'qwen-image-3.0-pro': {
    ...bailian,
    label: '千问图像 3.0 Pro',
    sizes: seedreamSizes,
    maxReferences: 3,
    maxCount: 6,
    negativePrompt: true,
    promptExtend: true,
    customSize: { minPixels: 512 ** 2, maxPixels: 2048 ** 2, maxRatio: 8 },
    autoSizeWithRatio: true,
  },
  'wan2.7-image': { ...wan, label: '万相 2.7' },
  'wan2.7-image-pro': {
    ...wan,
    label: '万相 2.7 Pro',
    sizes: [...wan.sizes, '4K'],
    editSizes: wan.sizes,
    customSize: { ...wan.customSize, maxPixels: 4096 ** 2 },
  },
}

// OpenRouter 按输出档位和每张参考图计费；自动画质显示区间。
function grokImagePrice({ size, quality, count = 1 }: GenerateOptions, referenceCount: number) {
  const cents = (size === '1K' ? 4 : 6) * count + referenceCount
  const low = `$${(cents / 100).toFixed(2)}`
  const medium = `$${((cents + 2 * count) / 100).toFixed(2)}`
  if (quality === 'low') return low
  if (quality === 'medium') return medium
  return `${low}–${medium}`
}

export function getMaxCount(
  options: Pick<GenerateOptions, 'model' | 'group'>,
  _referenceCount: number,
) {
  const config = imageModels[options.model]
  return (options.group ? config.maxGroup : config.maxCount) ?? 1
}

export function getImageSizes(model: ImageModelId, referenceCount: number, group = false) {
  const config = imageModels[model]
  return (referenceCount || group) && config.editSizes ? config.editSizes : config.sizes
}

/** 历史记录里存过方舟原始模型 id，展示时映射回统一标签。 */
export function imageModelLabel(model: string) {
  if (model === seedreamModel) return imageModels['seedream-5-5'].label
  return imageModels[model as ImageModelId]?.label ?? model
}

/** 生图参数，页面表单、MCP 工具和生图接口共用；字段名用驼峰，调接口时再转下划线。 */
export const generateOptionsSchema = z.object({
  model: z.enum(imageModelIds).default('seedream-5-5'),
  aspectRatio: z.enum(imageRatios).default('auto'),
  size: z.enum(imageSizes).default(defaultImageSize),
  quality: z.enum(imageQualities).optional(),
  count: z.number().int().positive().optional().describe('默认 1；组图模式下是张数上限'),
  group: z.boolean().optional().describe('生成内容关联的组图，默认关闭'),
  negativePrompt: z.string().trim().optional().describe('千问：不希望出现的内容'),
  seed: z.number().int().min(0).max(2147483647).optional().describe('百炼：随机种子，不填则随机'),
  promptExtend: z.boolean().optional().describe('千问：提示词智能改写，默认开启'),
  width: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('自定义宽度，与 height 同传，覆盖比例和分辨率'),
  height: z.number().int().positive().optional().describe('自定义高度（像素）'),
  outputFormat: z.enum(imageFormats).optional(),
  background: z.enum(imageBackgrounds).default('auto'),
  // 方舟默认打“AI 生成”水印，这里默认关
  watermark: z.boolean().default(false),
})
export type GenerateOptions = z.infer<typeof generateOptionsSchema>

/** 恢复旧偏好或切换编辑模式时，仅保留当前模型支持的选项。 */
export function normalizeImageOptions(
  model: ImageModelId,
  values: Partial<GenerateOptions>,
  referenceCount: number,
): GenerateOptions {
  const config = imageModels[model]
  const background = config.backgrounds.find((item) => item === values.background) ?? 'auto'
  const aspectRatio = config.ratios.find((item) => item === values.aspectRatio) ?? 'auto'
  const group = Boolean(config.maxGroup && values.group)
  const sizes = getImageSizes(model, referenceCount, group)
  const limit = getMaxCount({ model, group }, referenceCount)
  return {
    model,
    ...(group && { group }),
    ...(values.count !== undefined &&
      limit > 1 && { count: Math.min(limit, Math.max(1, values.count)) }),
    ...(config.negativePrompt &&
      values.negativePrompt && { negativePrompt: values.negativePrompt }),
    ...(config.maxSeed && values.seed !== undefined && { seed: values.seed }),
    ...(config.promptExtend &&
      values.promptExtend !== undefined && { promptExtend: values.promptExtend }),
    ...(config.customSize &&
      (values.width !== undefined || values.height !== undefined) && {
        width: values.width,
        height: values.height,
      }),
    aspectRatio,
    size:
      config.autoSizeWithRatio && aspectRatio === 'auto'
        ? defaultImageSize
        : (sizes.find((item) => item === values.size) ?? defaultImageSize),
    ...(config.qualities && {
      quality: config.qualities.find((item) => item === values.quality) ?? 'auto',
    }),
    outputFormat:
      background === 'transparent'
        ? 'png'
        : (config.formats.find((item) => item === values.outputFormat) ??
          config.formats[0] ??
          'png'),
    background,
    watermark: config.watermark && values.watermark === true,
  }
}

/** 外部请求不能像界面偏好一样静默降级。 */
export function validateImageOptions(input: GenerateOptions, referenceCount: number) {
  const config = imageModels[input.model]
  if (referenceCount > config.maxReferences) {
    throw new Error(`${config.label} 最多支持 ${config.maxReferences} 张参考图`)
  }
  if (input.group && !config.maxGroup) throw new Error(`${config.label} 不支持组图`)
  const max = getMaxCount(input, referenceCount)
  const count = input.count ?? 1
  if (!Number.isInteger(count) || count < 1 || count > max)
    throw new Error(`生成张数应为 1–${max} 张`)
  if (input.negativePrompt !== undefined && !config.negativePrompt)
    throw new Error(`${config.label} 不支持负面提示词`)
  if (input.promptExtend !== undefined && !config.promptExtend)
    throw new Error(`${config.label} 不支持提示词改写`)
  if (
    input.seed !== undefined &&
    (!config.maxSeed ||
      !Number.isInteger(input.seed) ||
      input.seed < 0 ||
      input.seed > config.maxSeed)
  ) {
    throw new Error(
      config.maxSeed ? `随机种子应为 0–${config.maxSeed} 的整数` : `${config.label} 不支持随机种子`,
    )
  }
  const { width, height } = input
  if (width !== undefined || height !== undefined) {
    const limits = config.customSize
    if (!limits) throw new Error(`${config.label} 不支持自定义尺寸`)
    if (
      !width ||
      !height ||
      width < 1 ||
      height < 1 ||
      !Number.isInteger(width) ||
      !Number.isInteger(height)
    ) {
      throw new Error('自定义宽高必须同时填写正整数')
    }
    const maxPixels =
      config.editSizes && (referenceCount || input.group) ? 2048 ** 2 : limits.maxPixels
    const alignment = limits.alignment ?? 1
    const align = (side: number) => Math.ceil(side / alignment) * alignment
    if (width * height < limits.minPixels || align(width) * align(height) > maxPixels) {
      throw new Error(`自定义尺寸总像素应在 ${limits.minPixels}–${maxPixels} 之间`)
    }
    if (Math.max(width, height) > Math.min(width, height) * limits.maxRatio) {
      throw new Error(`自定义宽高比应在 1:${limits.maxRatio} 到 ${limits.maxRatio}:1 之间`)
    }
  }
  if (
    !width &&
    config.autoSizeWithRatio &&
    input.aspectRatio === 'auto' &&
    input.size !== defaultImageSize
  ) {
    throw new Error('千问自动比例下尺寸由模型决定，请指定图片比例后再选择分辨率')
  }
  const valid = normalizeImageOptions(input.model, input, referenceCount)
  if (valid.aspectRatio !== input.aspectRatio) throw new Error(`${config.label} 不支持该图片比例`)
  if (!width && valid.size !== input.size) {
    throw new Error(
      `${config.label} 当前仅支持 ${getImageSizes(input.model, referenceCount, input.group).join('、')}`,
    )
  }
  if (input.quality !== undefined && valid.quality !== input.quality) {
    throw new Error(`${config.label} 不支持该画质设置`)
  }
  if (valid.background !== input.background) throw new Error(`${config.label} 不支持设置背景`)
  if (input.outputFormat !== undefined && valid.outputFormat !== input.outputFormat) {
    throw new Error(
      input.background === 'transparent'
        ? '透明背景只能输出 png'
        : `${config.label} 不支持该输出格式`,
    )
  }
  if (valid.watermark !== input.watermark) throw new Error(`${config.label} 不支持水印`)
}

export const referenceImageLimit = Math.max(
  ...imageModelIds.map((id) => imageModels[id].maxReferences),
)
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
