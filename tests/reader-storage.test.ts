import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  FONT_KEY,
  PREFS_KEY,
  readReaderSnapshot,
  readerCookie,
} from '../src/features/novels/reader-storage.ts'

/** 模拟浏览器把 readerCookie 写入后，下一次请求带上的 Cookie 头。 */
function cookieHeader(...pairs: Array<[string, string | null]>) {
  return pairs
    .map(([key, value]) => readerCookie(key, value)?.split(';')[0])
    .filter(Boolean)
    .join('; ')
}

const EMPTY = { font: null, prefs: null }

await test('写入的设置能从 Cookie 头原样读回', () => {
  const prefs = JSON.stringify({
    theme: 'sepia',
    lineHeight: 'loose',
    width: 'wide',
    fontFamily: 'serif',
    firstLineIndent: true,
    paperMode: false,
  })
  const snapshot = readReaderSnapshot(cookieHeader([FONT_KEY, '22'], [PREFS_KEY, prefs]))
  assert.deepEqual(snapshot, { font: '22', prefs })
})

await test('JSON 里的引号、逗号等会被转义，不会破坏 Cookie 头', () => {
  const messy = 'a=b; c,d "e" \\f'
  const snapshot = readReaderSnapshot(`other=1; ${cookieHeader([PREFS_KEY, messy])}`)
  assert.equal(snapshot.prefs, messy)
  assert.equal(snapshot.font, null)
})

await test('没有镜像 cookie、值为空或损坏时回退为 null', () => {
  assert.deepEqual(readReaderSnapshot(undefined), EMPTY)
  assert.deepEqual(readReaderSnapshot(null), EMPTY)
  assert.deepEqual(readReaderSnapshot(''), EMPTY)
  assert.deepEqual(readReaderSnapshot('theme=dark; session=abc'), EMPTY)
  assert.deepEqual(readReaderSnapshot('novel-font-size=; novel-reader-prefs='), EMPTY)
  assert.deepEqual(readReaderSnapshot('novel-font-size=%E4%B8'), EMPTY)
})

await test('过长的值不会被采用', () => {
  assert.deepEqual(readReaderSnapshot(`novel-font-size=${'7'.repeat(2001)}`), EMPTY)
})

await test('null 表示删除 cookie，不需要镜像的键不产生 cookie', () => {
  assert.equal(
    readerCookie(PREFS_KEY, null),
    'novel-reader-prefs=; Path=/; SameSite=Lax; Max-Age=0',
  )
  assert.equal(
    readerCookie(FONT_KEY, '20'),
    'novel-font-size=20; Path=/; SameSite=Lax; Max-Age=31536000',
  )
  assert.equal(readerCookie('novel:bookmarks:abc', '[1]'), null)
})
