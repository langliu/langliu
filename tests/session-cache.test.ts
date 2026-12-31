import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createSessionCache } from '../src/auth/session-cache'

await test('并发查询合并成一次请求，TTL 内复用结果，过期后重新查询', async () => {
  let clock = 1000
  let calls = 0
  const cache = createSessionCache(
    async () => ++calls,
    60_000,
    () => clock,
  )

  const [a, b] = await Promise.all([cache.get(), cache.get()])
  assert.equal(a, 1)
  assert.equal(b, 1)
  assert.equal(calls, 1)

  clock += 59_999
  assert.equal(await cache.get(), 1)
  assert.equal(calls, 1)

  clock += 1
  assert.equal(await cache.get(), 2)
  assert.equal(calls, 2)
})

await test('clear 后立即失效，清空前未完成的请求回来不会写回缓存', async () => {
  const pending: Array<(value: string | null) => void> = []
  let calls = 0
  const cache = createSessionCache<string | null>(
    () => {
      calls++
      return new Promise((resolve) => pending.push(resolve))
    },
    60_000,
    () => 0,
  )

  const first = cache.get()
  cache.clear()
  const second = cache.get()
  pending[0]('旧会话')
  pending[1]('新会话')

  assert.equal(await first, '旧会话')
  assert.equal(await second, '新会话')
  assert.equal(await cache.get(), '新会话')
  assert.equal(calls, 2)
})
