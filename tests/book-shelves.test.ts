import assert from 'node:assert/strict'
import { test } from 'node:test'

import { currentShelf, shelfBookIds, type Library } from '../src/features/books/library'

const library: Library = {
  collections: [{ id: 'poetry', name: '诗歌', bookIds: ['a', 'b'] }],
  percent: { a: 0, b: 43, c: 91 },
  wanted: ['d'],
  finished: ['b'],
}

void test('正在阅读保留刚开始的图书，排除手动读完的书，不影响自定义藏书', () => {
  const ids = (id: string) => shelfBookIds(library, currentShelf(library, id))
  assert.deepEqual(ids('reading'), new Set(['a', 'c']))
  assert.deepEqual(ids('poetry'), new Set(['a', 'b']))
  assert.deepEqual(ids('wanted'), new Set(['d']))
  assert.deepEqual(ids('finished'), new Set(['b']))
  assert.equal(ids('deleted-collection'), null)
})
