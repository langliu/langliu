import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isReaderRoute, READER_PATH_RE } from '../src/features/books/model'

await test('READER_PATH_RE 只匹配阅读页，详情、编辑、书架和书名里带 read 的都不算', () => {
  assert.ok(READER_PATH_RE.test('/books/abc/read'))
  assert.ok(READER_PATH_RE.test('/books/abc/read/ch1'))
  assert.ok(!READER_PATH_RE.test('/books/abc'))
  assert.ok(!READER_PATH_RE.test('/books/abc/chapters/ch1'))
  assert.ok(!READER_PATH_RE.test('/books'))
  assert.ok(!READER_PATH_RE.test('/books/read'))
  assert.ok(!READER_PATH_RE.test('/books/abc/reader/ch1'))
})

await test('isReaderRoute 看整条路由链，只有链上出现阅读页才算', () => {
  assert.ok(
    isReaderRoute([{ pathname: '/' }, { pathname: '/books' }, { pathname: '/books/abc/read' }]),
  )
  assert.ok(isReaderRoute([{ pathname: '/books/abc' }, { pathname: '/books/abc/read/ch1' }]))
  assert.ok(!isReaderRoute([{ pathname: '/' }, { pathname: '/books' }, { pathname: '/books/abc' }]))
  assert.ok(!isReaderRoute([{ pathname: '/books/abc/chapters/ch1' }]))
  assert.ok(!isReaderRoute([{ pathname: '/books/read' }]))
})
