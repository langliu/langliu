import assert from 'node:assert/strict'
import { test } from 'node:test'

import { generateWithBailian } from '../src/features/image/bailian.server'
import {
  generateOptionsSchema,
  imageModelIds,
  imageModels,
  normalizeImageOptions,
  validateImageOptions,
} from '../src/features/image/model'
import { generateWithSeedream } from '../src/features/image/seedream.server'

void test('each model accepts its defaults and enforces its reference limit', () => {
  for (const model of imageModelIds) {
    const options = generateOptionsSchema.parse({ model })
    const limit = imageModels[model].maxReferences
    validateImageOptions(options, limit)
    assert.throws(() => validateImageOptions(options, limit + 1), /参考图/)
  }
})

void test('restore compatible preferences but reject unsupported API combinations', () => {
  const muse = generateOptionsSchema.parse({
    model: 'meta/muse-image-2',
    aspectRatio: '9:19.5',
    size: '4K',
    outputFormat: 'webp',
  })
  validateImageOptions(muse, 10)
  assert.throws(() => validateImageOptions({ ...muse, watermark: true }, 0), /水印/)
  assert.throws(() => validateImageOptions({ ...muse, background: 'opaque' }, 0), /背景/)
  const seedream = normalizeImageOptions('seedream-5-5', muse, 0)
  assert.deepEqual(seedream, generateOptionsSchema.parse({ outputFormat: 'png' }))
  assert.throws(
    () => validateImageOptions({ ...seedream, outputFormat: 'jpeg', background: 'transparent' }, 0),
    /透明背景/,
  )
  const wan = normalizeImageOptions('wan2.7-image-pro', muse, 0)
  assert.equal(wan.size, '4K')
  validateImageOptions(wan, 0)
  assert.throws(() => validateImageOptions(wan, 1), /2K/)
  assert.equal(normalizeImageOptions(wan.model, wan, 1).size, '2K')
  assert.throws(() => validateImageOptions({ ...wan, model: 'wan2.7-image' }, 0), /2K/)
})

void test('Bailian sends Wan tiers, Qwen automatic size, or explicit pixel dimensions', async (t) => {
  const sizes: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
    if (!init) return new Response('image')
    assert.ok(typeof init.body === 'string')
    sizes.push(JSON.parse(init.body).parameters.size)
    return Response.json({
      output: { choices: [{ message: { content: [{ image: 'https://example.org/image' }] } }] },
    })
  })
  const input = {
    ...generateOptionsSchema.parse({ model: 'wan2.7-image-pro', size: '4K' }),
    prompt: '山',
    apiKey: 'test',
  }
  await generateWithBailian(input)
  await generateWithBailian({ ...input, aspectRatio: '1:1' })
  const qwen = { ...input, ...generateOptionsSchema.parse({ model: 'qwen-image-3.0-pro' }) }
  await generateWithBailian(qwen)
  assert.throws(() => validateImageOptions({ ...qwen, size: '1K' }, 0), /自动比例/)
  await generateWithBailian({ ...qwen, size: '1K', aspectRatio: '1:1' })
  assert.deepEqual(sizes, ['4K', '4096*4096', undefined, '1024*1024'])
})

void test('Seedream accepts custom pixel sizes but not batch or sequential generation', async (t) => {
  const options = generateOptionsSchema.parse({ width: 3840, height: 2160 })
  validateImageOptions(options, 0)
  assert.throws(() => validateImageOptions({ ...options, height: 2161 }, 0), /像素/)
  assert.throws(() => validateImageOptions({ ...options, count: 2 }, 0), /张/)
  assert.throws(() => validateImageOptions({ ...options, group: true }, 0), /组图/)
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.ok(typeof init.body === 'string')
    assert.equal(JSON.parse(init.body).size, '3840x2160')
    return Response.json({ data: [{ url: 'https://example.org/image', size: '3840x2160' }] })
  })
  const results = await generateWithSeedream({ ...options, prompt: '山', apiKey: 'test' })
  assert.equal(results[0].resolution, '3840x2160')
})

void test('custom sizes, seeds and batch limits follow the active model and mode', () => {
  const wan = generateOptionsSchema.parse({ model: 'wan2.7-image-pro', seed: 0, count: 4 })
  const custom = { ...wan, width: 4096, height: 4096 }
  validateImageOptions(custom, 0)
  assert.throws(() => validateImageOptions(custom, 1), /像素/)
  assert.throws(() => validateImageOptions({ ...custom, group: true }, 0), /像素/)
  assert.throws(() => validateImageOptions({ ...wan, count: 5 }, 0), /1–4/)
  assert.throws(() => validateImageOptions({ ...wan, negativePrompt: '文字' }, 0), /负面/)
  assert.throws(() => validateImageOptions({ ...wan, promptExtend: false }, 0), /改写/)
  const group = { ...wan, group: true, count: 12 }
  validateImageOptions(group, 9)
  assert.throws(() => validateImageOptions({ ...group, size: '4K' }, 0), /2K/)
  assert.equal(normalizeImageOptions(wan.model, { ...group, group: false }, 0).count, 4)
  const qwen = generateOptionsSchema.parse({
    model: 'qwen-image-3.0-pro',
    seed: 2147483647,
    count: 6,
  })
  validateImageOptions({ ...qwen, width: 512, height: 512 }, 0)
  assert.throws(() => validateImageOptions({ ...qwen, width: 512 }, 0), /宽高/)
  assert.throws(() => validateImageOptions({ ...qwen, width: 5000, height: 500 }, 0), /宽高比/)
  assert.throws(() => validateImageOptions({ ...qwen, seed: 2147483648 }, 0), /种子/)
})

void test('Bailian sends explicit false and seed zero and keeps all images from all choices', async (t) => {
  const parameters: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.ok(typeof init.body === 'string')
    parameters.push(JSON.parse(init.body).parameters)
    return Response.json({
      output: {
        choices: [
          {
            message: {
              content: [
                { text: 'ignore' },
                { image: 'https://example.org/1' },
                { image: 'https://example.org/2' },
              ],
            },
          },
          { message: { content: [{ image: 'https://example.org/3' }] } },
        ],
      },
    })
  })
  const input = {
    ...generateOptionsSchema.parse({}),
    prompt: '山',
    apiKey: 'test',
    count: 3,
    seed: 0,
  }
  const results = await generateWithBailian({ ...input, model: 'wan2.7-image', group: true })
  assert.deepEqual(
    results.map(({ url }) => url),
    [1, 2, 3].map((i) => `https://example.org/${i}`),
  )
  await generateWithBailian({
    ...input,
    model: 'qwen-image-3.0-pro',
    negativePrompt: '文字',
    promptExtend: false,
    width: 1200,
    height: 800,
  })
  assert.deepEqual(parameters, [
    { size: '2K', n: 3, seed: 0, enable_sequential: true, watermark: false },
    {
      size: '1200*800',
      n: 3,
      seed: 0,
      prompt_extend: false,
      negative_prompt: '文字',
      watermark: false,
    },
  ])
})
