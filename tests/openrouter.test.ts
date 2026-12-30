import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  imageModels,
  normalizeImageOptions,
  validateImageOptions,
} from '../src/features/image/model'
import { generateWithOpenRouter } from '../src/features/image/openrouter.server'

const input = {
  apiKey: 'test-key',
  model: 'meta/muse-image-2',
  prompt: '海边日落',
  aspectRatio: 'auto',
  size: '2K',
  outputFormat: 'png',
  background: 'auto',
  watermark: false,
} as const

void test('Muse Image 2 uses the Images API for generation and reference edits', async (t) => {
  const requests: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/images')
    assert.equal(init.method, 'POST')
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-key')
    assert.ok(typeof init.body === 'string')
    requests.push(JSON.parse(init.body))
    return Response.json({ data: [{ b64_json: 'iVBORw==' }] })
  })
  assert.deepEqual(await generateWithOpenRouter(input), [{ b64_json: 'iVBORw==' }])
  const url = 'https://example.org/ref.png'
  await generateWithOpenRouter({
    ...input,
    images: [url],
    aspectRatio: '3:2',
    outputFormat: 'jpeg',
  })
  const body = {
    model: input.model,
    prompt: input.prompt,
    resolution: '2K',
    output_format: 'png',
    response_format: 'b64_json',
  }
  assert.deepEqual(requests, [
    body,
    {
      ...body,
      aspect_ratio: '3:2',
      output_format: 'jpeg',
      input_references: [{ type: 'image_url', image_url: { url } }],
    },
  ])
})

void test('OpenRouter batch requests signed URLs and supports base64 fallback', async (t) => {
  const data = [{ url: 'https://example.org/out.png' }, { b64_json: 'iVBORw==' }]
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.ok(typeof init.body === 'string')
    const body = JSON.parse(init.body)
    assert.equal(body.n, 2)
    assert.equal(body.response_format, 'url')
    return Response.json({ data })
  })
  assert.deepEqual(await generateWithOpenRouter({ ...input, count: 2 }), data)
  assert.throws(() => validateImageOptions({ ...input, count: 11 }, 0), /10/)
  assert.throws(() => validateImageOptions({ ...input, group: true }, 0), /组图/)
  assert.throws(() => validateImageOptions({ ...input, width: 1024, height: 1024 }, 0), /自定义/)
})

void test('Grok uses its own quality, pricing and reference limits without output_format', async (t) => {
  const model = 'x-ai/grok-imagine-image-2.0'
  const options = normalizeImageOptions(
    model,
    { quality: 'medium', aspectRatio: '5:2', size: '1K' },
    1,
  )
  validateImageOptions(options, 5)
  assert.throws(() => validateImageOptions(options, 6), /5 张/)
  assert.throws(() => validateImageOptions({ ...options, size: '4K' }, 0), /2K/)
  assert.throws(() => validateImageOptions({ ...input, quality: 'low' }, 0), /画质/)
  const price = imageModels[model].estimatePrice
  assert.equal(price?.(options, 1), '$0.07')
  assert.equal(price?.({ ...options, count: 3 }, 1), '$0.19')
  assert.equal(price?.({ ...options, size: '2K', quality: 'auto' }, 0), '$0.06–$0.08')
  const url = 'https://example.org/ref.png'
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.ok(typeof init.body === 'string')
    assert.deepEqual(JSON.parse(init.body), {
      model,
      prompt: input.prompt,
      resolution: '1K',
      quality: 'medium',
      aspect_ratio: '5:2',
      response_format: 'b64_json',
      input_references: [{ type: 'image_url', image_url: { url } }],
    })
    return Response.json({ data: [{ b64_json: 'iVBORw==' }] })
  })
  await generateWithOpenRouter({ ...input, ...options, images: [url] })
})

void test('MAI-Image-2.7 sends only aspect ratio and background', async (t) => {
  const model = 'microsoft/mai-image-2.7'
  const options = normalizeImageOptions(model, { aspectRatio: '4:3', background: 'transparent' }, 0)
  validateImageOptions(options, 5)
  assert.throws(() => validateImageOptions(options, 6), /5 张/)
  assert.throws(() => validateImageOptions({ ...options, count: 2 }, 0), /1–1/)
  assert.equal(options.outputFormat, 'png')
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.ok(typeof init.body === 'string')
    assert.deepEqual(JSON.parse(init.body), {
      model,
      prompt: input.prompt,
      aspect_ratio: '4:3',
      background: 'transparent',
      response_format: 'b64_json',
    })
    return Response.json({ data: [{ b64_json: 'iVBORw==' }] })
  })
  assert.deepEqual(await generateWithOpenRouter({ ...input, ...options }), [
    { b64_json: 'iVBORw==' },
  ])
})

void test('Muse Image 2 reports missing credentials and provider errors', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { message: 'Insufficient credits' } }, { status: 402 }),
  )
  await assert.rejects(generateWithOpenRouter({ ...input, apiKey: '' }), /OpenRouter API Key/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(generateWithOpenRouter(input), /402.*Insufficient credits/)
})
