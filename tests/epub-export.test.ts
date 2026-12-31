import assert from 'node:assert/strict'
import { test } from 'node:test'

import { XMLValidator } from 'fast-xml-parser'

import { buildEpub } from '../src/features/books/epub-export'
import { readZip } from '../src/features/books/import/zip'
import type { BookDetail } from '../src/features/books/model'

const book: BookDetail = {
  id: 'abc',
  name: '书 & <名>',
  author: '作者',
  intro: '简介',
  cover: '/covers/abc.png',
  status: 'completed',
  createdAt: 0,
  updatedAt: 0,
  wordCount: 1,
  chapterCount: 2,
  readingProgress: null,
  looseChapters: [{ id: 'a', index: 1, volumeId: null, title: '序', wordCount: 0 }],
  volumes: [
    {
      id: 'v',
      name: '卷 & 一',
      chapters: [{ id: 'b', index: 2, volumeId: 'v', title: '正文', wordCount: 1 }],
    },
  ],
}

void test('EPUB 首条不压缩，分卷、正文和插图按阅读顺序写入，可解包并解析 XML', async (t) => {
  const png = new Uint8Array(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  )
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(png))
  const { bytes, missing } = await buildEpub(book, async () => [
    { id: 'b', content: '甲 & <乙>\n![图"一](/covers/abc.png)\n```js\n  a < b\n```' },
    { id: 'a', content: '前言' },
  ])
  assert.equal(missing, 0)
  assert.equal(fetch.mock.callCount(), 1)
  const decode = new TextDecoder()
  assert.equal(new DataView(bytes.buffer).getUint16(8, true), 0)
  assert.equal(decode.decode(bytes.subarray(30, 58)), 'mimetypeapplication/epub+zip')
  const zip = readZip(bytes.buffer)
  async function text(path: string) {
    const source = decode.decode(await zip.bytes(path))
    assert.equal(XMLValidator.validate(source), true)
    return source
  }
  assert.match(await text('META-INF/container.xml'), /full-path="content.opf"/)
  const opf = await text('content.opf')
  assert.match(opf, /书 &amp; &lt;名&gt;/)
  const coverId = /<meta name="cover" content="([^"]+)"\/>/.exec(opf)?.[1]
  assert.ok(coverId)
  assert.ok(
    opf.includes(
      `<item id="${coverId}" href="images/image0.png" media-type="image/png" properties="cover-image"/>`,
    ),
  )
  assert.match(opf, /idref="c1".*idref="c2"/)
  assert.match(opf, /id="css" href="styles\/book\.css" media-type="text\/css"/)
  const css = new TextDecoder().decode(await zip.bytes('styles/book.css'))
  assert.match(css, /text-indent:2em/)
  assert.match(await text('nav.xhtml'), /href="styles\/book\.css"/)
  assert.doesNotMatch(await text('c1.xhtml'), /<style>/)
  assert.match(await text('nav.xhtml'), /序.*卷 &amp; 一.*正文/)
  assert.match(await text('c1.xhtml'), /前言/)
  const chapter = await text('c2.xhtml')
  assert.match(chapter, /甲 &amp; &lt;乙&gt;/)
  assert.match(chapter, /<code>  a &lt; b<\/code>/)
  assert.match(chapter, /src="images\/image0.png" alt="图&quot;一"/)
  assert.deepEqual(await zip.bytes('images/image0.png'), png)
})

void test('没有章节或导出时章节已被删除，不生成残缺文件', async () => {
  await assert.rejects(
    buildEpub({ ...book, looseChapters: [], volumes: [] }, async () => []),
    /没有章节/,
  )
  await assert.rejects(
    buildEpub({ ...book, cover: null }, async () => []),
    /章节已变更/,
  )
})

void test('外部插图不可访问时保留原图链接并报告缺图', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }))
  const { bytes, missing } = await buildEpub({ ...book, cover: null }, async () => [
    { id: 'a', content: '![原图](https://example.org/a?x=1&y=2)' },
    { id: 'b', content: '' },
  ])
  assert.equal(missing, 1)
  const opf = new TextDecoder().decode(await readZip(bytes.buffer).bytes('content.opf'))
  assert.doesNotMatch(opf, /name="cover"|cover-image/)
  assert.match(
    new TextDecoder().decode(await readZip(bytes.buffer).bytes('c1.xhtml')),
    /href="https:\/\/example.org\/a\?x=1&amp;y=2"/,
  )
})
