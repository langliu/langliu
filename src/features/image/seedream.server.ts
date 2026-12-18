import { env } from 'void/env'

import { imageDimensions, seedreamModel, type GenerateOptions } from './model'

type ArkImageResponse = { data: { url?: string; size?: string }[] }

export function isArkConfigured() {
  return Boolean(env.ARK_API_KEY)
}

async function arkErrorMessage(response: Response) {
  const text = await response.text()
  try {
    const { error } = JSON.parse(text) as { error?: { code?: string; message?: string } }
    return `生图失败（${error?.code ?? response.status}）：${error?.message ?? text.slice(0, 200)}`
  } catch {
    return `生图失败（${response.status}）：${text.slice(0, 200) || response.statusText}`
  }
}

/** 调用火山方舟 Seedream 生图接口，返回图片字节与实际尺寸。 */
export async function generateWithSeedream(
  input: GenerateOptions & { prompt: string; images?: string[] },
) {
  if (!env.ARK_API_KEY) throw new Error('未配置 ARK_API_KEY，无法生成图片。')
  const images = input.images ?? []
  const response = await fetch('https://ark.cn-beijing.volces.com/api/v3/images/generations', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.ARK_API_KEY}`,
    },
    body: JSON.stringify({
      model: seedreamModel,
      prompt: input.prompt,
      size: imageDimensions[input.aspectRatio][input.size],
      output_format: input.outputFormat,
      background: input.background,
      watermark: input.watermark,
      ...(images.length ? { image: images } : {}),
    }),
  })
  if (!response.ok) throw new Error(await arkErrorMessage(response))
  const [first] = ((await response.json()) as ArkImageResponse).data ?? []
  if (!first?.url) throw new Error('生图服务没有返回图片。')
  // 结果 URL 只有 24 小时有效，立即取回交给调用方落盘
  const image = await fetch(first.url)
  if (!image.ok) throw new Error('下载生成结果失败。')
  return { bytes: new Uint8Array(await image.arrayBuffer()), resolution: first.size }
}
