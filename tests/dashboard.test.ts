import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseLayout, sections } from '../src/app/dashboard-layout.ts'
import { frequentSites } from '../src/features/nav/frequent.ts'

await test('工作台保留已有排序，补齐新模块，忽略重复和失效配置', () => {
  const layout = parseLayout(
    { order: ['rss', 'old', 'rss', 'reading'], hidden: ['images', 'old', 'images'], navHome: true },
    false,
  )
  assert.deepEqual(layout, {
    order: ['rss', 'reading', 'tasks', 'sites', 'images'],
    hidden: ['images'],
    navHome: false,
  })
  assert.deepEqual(parseLayout(null, true).order, Object.keys(sections))
  assert.equal(
    parseLayout({ hidden: Object.keys(sections) }, false).hidden.length,
    Object.keys(sections).length - 1,
  )
})

await test('置顶优先，再按分数和原顺序取六个有效站点', () => {
  const links = Array.from('abcdefgh').map((id, i) => ({
    id,
    title: id,
    url: i === 0 ? 'mailto:a@example.com' : `https://${id}.example`,
    description: null,
    subcategoryId: 'sub',
    pinnedAt: i >= 6 ? i : null,
  }))
  const board = [{ id: 'cat', name: 'cat', subcategories: [{ id: 'sub', name: 'sub', links }] }]
  const sites = frequentSites(board, [
    { linkId: 'missing', score: 200 },
    { linkId: 'f', score: 10 },
    { linkId: 'e', score: 5 },
  ])
  assert.deepEqual(
    sites.map((s) => s.id),
    ['h', 'g', 'f', 'e', 'b', 'c'],
  )
})
