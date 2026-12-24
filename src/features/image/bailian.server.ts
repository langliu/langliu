import { bailianImageSize, imageModels, type GenerateOptions } from './model'

type BailianImageResponse = {
  output?: { choices?: { message?: { content?: { image?: string }[] } }[] }
  usage?: { width?: number; height?: number }
}

async function bailianErrorMessage(response: Response) {
  const text = await response.text()
  try {
    const { code, message } = JSON.parse(text) as { code?: string; message?: string }
    return `生图失败（${code ?? response.status}）：${message ?? text.slice(0, 200)}`
  } catch {
    return `生图失败（${response.status}）：${text.slice(0, 200) || response.statusText}`
  }
}

/** 调用阿里百炼 Token Plan 生图接口（千问图像 / 万相），apiKey 由调用方解析。 */
export async function generateWithBailian(
  input: GenerateOptions & { prompt: string; images?: string[]; apiKey: string },
) {
  if (!input.apiKey) throw new Error('未配置阿里百炼 API Key，请到设置页填写。')
  // 编辑类模型的参考图排在文本前
  const content: Record<string, string>[] = (input.images ?? []).map((image) => ({ image }))
  content.push({ text: input.prompt })
  const response = await fetch(
    'https://token-plan.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        input: { messages: [{ role: 'user', content }] },
        parameters: {
          // 万相组图省略 n 会默认生成最多 12 张。
          n: input.count ?? 1,
          enable_sequential: input.group || undefined,
          negative_prompt: input.negativePrompt,
          seed: input.seed,
          prompt_extend: input.promptExtend,
          // 千问仅接受像素尺寸，万相在自动比例下可直接传分辨率档位。
          size: input.width
            ? `${input.width}*${input.height}`
            : input.aspectRatio !== 'auto'
              ? bailianImageSize(input.aspectRatio, input.size)
              : imageModels[input.model].autoSizeWithRatio
                ? undefined
                : input.size,
          watermark: input.watermark,
        },
      }),
    },
  )
  if (!response.ok) throw new Error(await bailianErrorMessage(response))
  const payload = (await response.json()) as BailianImageResponse
  const { width, height } = payload.usage ?? {}
  const resolution = width && height ? `${width}x${height}` : ''
  const images = payload.output?.choices?.flatMap(
    (choice) =>
      choice.message?.content?.flatMap(({ image }) =>
        image ? [{ url: image, resolution }] : [],
      ) ?? [],
  )
  if (!images?.length) throw new Error('生图服务没有返回图片。')
  return images
}
