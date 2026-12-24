import { Buffer } from 'node:buffer'

import { z } from 'zod'

import type { GenerateOptions } from './model'

const responseSchema = z.object({
  data: z.array(z.object({ b64_json: z.string().optional() })).optional(),
  error: z.object({ message: z.string().optional() }).optional(),
})

export async function generateWithOpenRouter(
  input: GenerateOptions & { prompt: string; images?: string[]; apiKey: string },
) {
  if (!input.apiKey) throw new Error('未配置 OpenRouter API Key，请到设置页填写。')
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
      resolution: input.size,
      output_format: input.outputFormat,
      response_format: 'b64_json',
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
  const image = result.data?.[0]?.b64_json
  if (!image) throw new Error('OpenRouter 没有返回图片。')
  // Images API 不返回实际像素尺寸。
  return { bytes: Buffer.from(image, 'base64'), resolution: '' }
}
