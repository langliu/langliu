import { z } from 'zod'

import { imageModels, type GenerateOptions } from './model'

const responseSchema = z.object({
  data: z
    .array(z.object({ b64_json: z.string().optional(), url: z.string().optional() }))
    .optional(),
  error: z.object({ message: z.string().optional() }).optional(),
})

export async function generateWithOpenRouter(
  input: GenerateOptions & { prompt: string; images?: string[]; apiKey: string },
) {
  if (!input.apiKey) throw new Error('未配置 OpenRouter API Key，请到设置页填写。')
  const config = imageModels[input.model]
  const response = await fetch('https://openrouter.ai/api/v1/images', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify({
      model: input.model,
      prompt: input.prompt,
      aspect_ratio: input.aspectRatio === 'auto' ? undefined : input.aspectRatio,
      resolution: config.resolution === false ? undefined : input.size,
      output_format: config.formats.length ? input.outputFormat : undefined,
      background:
        config.backgrounds.length && input.background !== 'auto' ? input.background : undefined,
      quality: config.qualities ? (input.quality ?? 'auto') : undefined,
      n: input.count,
      response_format: (input.count ?? 1) > 1 ? 'url' : 'b64_json',
      input_references: input.images?.length
        ? input.images.map((url) => ({ type: 'image_url', image_url: { url } }))
        : undefined,
    }),
  })
  const { data: result } = responseSchema.safeParse(await response.json().catch(() => null))
  if (!response.ok || result?.error || !result) {
    throw new Error(
      `OpenRouter 生图失败（${response.status}）：${result?.error?.message ?? '响应异常'}`,
    )
  }
  if (!result.data?.length) throw new Error('OpenRouter 没有返回图片。')
  return result.data
}
