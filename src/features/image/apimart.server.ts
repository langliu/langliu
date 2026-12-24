import { z } from 'zod'

import type { GenerateOptions } from './model'

const baseUrl = 'https://api.apimart.ai/v1'
const submission = z.object({ data: z.array(z.object({ task_id: z.string().min(1) })) })
const errorInfo = z.object({ message: z.string().optional() })
const task = z.object({
  data: z.object({
    status: z.string(),
    error: z.unknown().optional(),
    result: z.unknown().optional(),
  }),
})
const output = z.object({ images: z.array(z.object({ url: z.array(z.string()) })) })

export async function generateWithApimart(
  input: GenerateOptions & { prompt: string; images?: string[]; apiKey: string },
) {
  if (!input.apiKey) throw new Error('未配置 APIMart API Key，请到设置页填写。')
  const headers = { Authorization: `Bearer ${input.apiKey}`, Accept: 'application/json' }
  const key = crypto.randomUUID()
  const response = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      model: input.model,
      prompt: input.prompt,
      n: 1,
      resolution: input.width ? `${input.width}x${input.height}` : input.size,
      aspect_ratio: input.width || input.aspectRatio === 'auto' ? undefined : input.aspectRatio,
      image_urls: input.images?.length ? input.images : undefined,
    }),
  }).catch(() => {
    throw new Error(`APIMart 提交结果未知，请勿重复提交。幂等键：${key}`)
  })
  const body = await response.json().catch(() => null)
  const id = submission.safeParse(body).data?.data[0]?.task_id
  if (!response.ok || !id) {
    const message = z.object({ error: errorInfo }).safeParse(body).data?.error.message
    throw new Error(
      `APIMart 提交异常（${response.status}）：${message ?? '未获得任务 ID'}。幂等键：${key}`,
    )
  }

  // 任务已受理，只重试查询，不能重新生成。为下载和写入存储预留请求次数。
  const deadline = Date.now() + 180000
  let delay = 5000
  for (let i = 0; i < 36 && Date.now() + delay <= deadline; i++) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const poll = await fetch(`${baseUrl}/tasks/${encodeURIComponent(id)}?language=zh`, {
      headers,
      signal: AbortSignal.timeout(15000),
    }).catch(() => null)
    if (!poll) continue
    const payload = await poll.json().catch(() => null)
    if (poll.status === 429 || poll.status >= 500) {
      delay = Math.max(5000, Number(poll.headers.get('Retry-After')) * 1000 || 0)
      continue
    }
    delay = 5000
    if (!poll.ok)
      throw new Error(`APIMart 查询失败（${poll.status}），请核对任务 ${id}，勿重复提交。`)
    const data = task.safeParse(payload).data?.data
    if (data?.status === 'failed')
      throw new Error(
        `APIMart 生图失败（${id}）：${errorInfo.safeParse(data.error).data?.message ?? '未知错误'}`,
      )
    if (data?.status === 'completed') {
      const url = output.safeParse(data.result).data?.images[0]?.url[0]
      if (!url) throw new Error(`APIMart 任务 ${id} 已完成，但未返回图片地址。`)
      return [{ url }]
    }
  }
  throw new Error(`APIMart 等待超时，任务 ${id} 可能仍在生成，请先查询状态，勿重复提交。`)
}
