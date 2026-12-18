import { bailianImageSize, type ImageRatio, type ImageSize } from './model'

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
  input: {
    model: string
    aspectRatio: ImageRatio
    size: ImageSize
    watermark: boolean
  } & {
    prompt: string
    images?: string[]
    apiKey: string
  },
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
        // 比例选「自动判断」时不传 size，由模型按提示词推荐分辨率
        parameters: {
          ...(input.aspectRatio === 'auto'
            ? {}
            : { size: bailianImageSize(input.aspectRatio, input.size) }),
          watermark: input.watermark,
        },
      }),
    },
  )
  if (!response.ok) throw new Error(await bailianErrorMessage(response))
  const payload = (await response.json()) as BailianImageResponse
  const url = payload.output?.choices?.[0]?.message?.content?.find((item) => item.image)?.image
  if (!url) throw new Error('生图服务没有返回图片。')
  // 结果 URL 只有 24 小时有效，立即取回交给调用方落盘
  const image = await fetch(url)
  if (!image.ok) throw new Error('下载生成结果失败。')
  const { width, height } = payload.usage ?? {}
  const resolution = width && height ? `${width}x${height}` : ''
  return { bytes: new Uint8Array(await image.arrayBuffer()), resolution }
}
