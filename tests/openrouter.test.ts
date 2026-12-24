import assert from 'node:assert/strict'
import { test } from 'node:test'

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

test('Muse Image 2 uses the Images API for generation and reference edits', async (t) => {
  const requests: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/images')
    assert.equal(init.method, 'POST')
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-key')
    requests.push(JSON.parse(String(init.body)))
    return Response.json({ data: [{ b64_json: 'iVBORw==' }] })
  })
  const { bytes } = await generateWithOpenRouter(input)
  assert.deepEqual([...bytes], [137, 80, 78, 71])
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

test('Muse Image 2 reports missing credentials and provider errors', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { message: 'Insufficient credits' } }, { status: 402 }),
  )
  await assert.rejects(generateWithOpenRouter({ ...input, apiKey: '' }), /OpenRouter API Key/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(generateWithOpenRouter(input), /402.*Insufficient credits/)
})
