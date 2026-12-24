import assert from 'node:assert/strict'
import { test } from 'node:test'

import { generateWithApimart } from '../src/features/image/apimart.server'
import { normalizeImageOptions, validateImageOptions } from '../src/features/image/model'

const model = 'muse-image-2-ext'
const input = {
  ...normalizeImageOptions(model, { size: '1K', aspectRatio: '4:5' }, 0),
  apiKey: 'test-key',
  prompt: '红色陶瓷杯',
}
const submitted = { code: 200, data: [{ task_id: 'task_01', status: 'submitted' }] }

void test('APIMart Muse enforces single WebP, supported ratios and aligned pixel budget', () => {
  assert.equal(input.outputFormat, 'webp')
  validateImageOptions(input, 10)
  assert.throws(() => validateImageOptions(input, 11), /参考图/)
  assert.throws(() => validateImageOptions({ ...input, count: 2 }, 0), /张/)
  assert.throws(() => validateImageOptions({ ...input, outputFormat: 'png' }, 0), /格式/)
  assert.throws(() => validateImageOptions({ ...input, seed: 0 }, 0), /种子/)
  assert.throws(() => validateImageOptions({ ...input, aspectRatio: '2.35:1' }, 0), /比例/)
  validateImageOptions({ ...input, width: 2560, height: 1800 - 8 }, 0)
  assert.throws(() => validateImageOptions({ ...input, width: 2560, height: 1800 }, 0), /像素/)
  assert.throws(() => validateImageOptions({ ...input, width: 2049, height: 512 }, 0), /宽高比/)
})

void test('APIMart submits only once and polls through transient errors until completed', async (t) => {
  const images = ['https://example.org/ref.png']
  const url = 'https://example.org/result.webp'
  const responses = [
    Response.json(submitted),
    Response.json({}, { status: 429, headers: { 'Retry-After': '8' } }),
    Response.json({ data: { status: 'processing', progress: 100 } }),
    Response.json({ data: { status: 'completed', result: { images: [{ url: [url] }] } } }),
  ]
  const waits: number[] = []
  t.mock.method(globalThis, 'setTimeout', (resolve: () => void, ms: number) => {
    waits.push(ms)
    resolve()
  })
  const requests: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, init })
    return responses.shift()
  })
  assert.deepEqual(await generateWithApimart({ ...input, images }), [{ url }])
  assert.deepEqual(waits, [5000, 8000, 5000])
  const [post, ...polls] = requests
  assert.equal(post.url, 'https://api.apimart.ai/v1/images/generations')
  assert.equal(post.init.method, 'POST')
  assert.ok(new Headers(post.init.headers).get('Idempotency-Key'))
  assert.ok(typeof post.init.body === 'string')
  assert.deepEqual(JSON.parse(post.init.body), {
    model,
    prompt: input.prompt,
    n: 1,
    resolution: '1K',
    aspect_ratio: '4:5',
    image_urls: images,
  })
  for (const request of requests)
    assert.equal(new Headers(request.init.headers).get('Authorization'), 'Bearer test-key')
  for (const poll of polls)
    assert.equal(poll.url, 'https://api.apimart.ai/v1/tasks/task_01?language=zh')
})

void test('APIMart exact resolution omits ratio and handles failed tasks even on HTTP 200', async (t) => {
  t.mock.method(globalThis, 'setTimeout', (resolve: () => void) => resolve())
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (!init.body)
      return Response.json({ data: { status: 'failed', error: { message: '生成失败' } } })
    assert.ok(typeof init.body === 'string')
    assert.deepEqual(JSON.parse(init.body), {
      model,
      prompt: input.prompt,
      n: 1,
      resolution: '1118x1118',
    })
    return Response.json(submitted)
  })
  await assert.rejects(generateWithApimart({ ...input, apiKey: '' }), /API Key/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(
    generateWithApimart({ ...input, width: 1118, height: 1118 }),
    /task_01.*生成失败/,
  )
  assert.equal(fetch.mock.callCount(), 2)
})
