import { strToU8, zipSync, type Zippable } from 'fflate'

import { imageExtensionFromBytes, imageMimeForExt } from '../../lib/image-format'
import { splitBookBlocks } from './blocks'
import { isAllowedRenderImageSrc, BOOK_IMAGE_MAX_BYTES } from './images'
import { readingOrder, type ChapterSummary, type BookDetail } from './model'

function xml(text: string) {
  return text
    .toWellFormed()
    .replace(/(?![\t\n\r])\p{Cc}|[\ufffe\uffff]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const STYLESHEET =
  'img{max-width:100%;height:auto}p{text-indent:2em;line-height:1.7}pre{white-space:pre-wrap;overflow-wrap:anywhere}figure{margin:1em 0;text-align:center}'

function page(title: string, body: string) {
  return strToU8(`<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">
<head><title>${xml(title)}</title><link rel="stylesheet" href="styles/book.css"/></head>
<body>${body}</body></html>`)
}

function tocItems(chapters: ChapterSummary[]) {
  return chapters
    .map(({ index, title }) => `<li><a href="c${index}.xhtml">${xml(title)}</a></li>`)
    .join('')
}

async function fetchPicture(src: string) {
  const response = await fetch(src, {
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok || Number(response.headers.get('content-length')) > BOOK_IMAGE_MAX_BYTES)
    return null
  const blob = await response.blob()
  if (blob.size > BOOK_IMAGE_MAX_BYTES) return null
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const ext = imageExtensionFromBytes(bytes)
  if (!ext) return null
  if (ext !== 'avif') return { bytes, ext }
  // AVIF 不是 EPUB 3 核心图片格式，转成 PNG 以便离线阅读。
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  return {
    bytes: new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()),
    ext: 'png' as const,
  }
}

export async function buildEpub(
  book: BookDetail,
  loadChapters: (ids: string[]) => Promise<{ id: string; content: string }[]>,
) {
  const chapters = readingOrder(book)
  if (!chapters.length) throw new Error('图书还没有章节')
  // EPUB 要求 mimetype 是首个条目，且不能压缩或带额外字段。
  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(
      `<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    ),
    'styles/book.css': strToU8(STYLESHEET),
  }
  const manifest: string[] = ['<item id="css" href="styles/book.css" media-type="text/css"/>']
  const spine: string[] = []
  const images = new Map<string, string | null>()
  let missing = 0
  let coverId: string | undefined

  async function picture(src: string) {
    if (images.has(src)) return images.get(src)
    const image = isAllowedRenderImageSrc(src) ? await fetchPicture(src).catch(() => null) : null
    if (!image) {
      images.set(src, null)
      missing++
      return null
    }
    const id = `image${images.size}`
    if (src === book.cover) coverId = id
    const path = `images/${id}.${image.ext}`
    files[path] = image.bytes
    images.set(src, path)
    manifest.push(
      `<item id="${id}" href="${path}" media-type="${imageMimeForExt(image.ext)}"${id === coverId ? ' properties="cover-image"' : ''}/>`,
    )
    return path
  }

  function addPage(id: string, title: string, content: string) {
    files[`${id}.xhtml`] = page(title, content)
    manifest.push(`<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`)
    spine.push(`<itemref idref="${id}"/>`)
  }

  const cover = book.cover && (await picture(book.cover))
  if (cover)
    addPage('cover', book.name, `<figure><img src="${cover}" alt="${xml(book.name)}"/></figure>`)
  for (let offset = 0; offset < chapters.length; offset += 32) {
    const batch = chapters.slice(offset, offset + 32)
    const rows = await loadChapters(batch.map((chapter) => chapter.id))
    const contents = new Map(rows.map((row) => [row.id, row.content]))
    for (const chapter of batch) {
      const content = contents.get(chapter.id)
      if (content === undefined) throw new Error('章节已变更，请刷新后重新下载')
      const body = [`<h1>${xml(chapter.title)}</h1>`]
      for (const block of splitBookBlocks(content)) {
        if (block.kind === 'text') body.push(`<p>${xml(block.text)}</p>`)
        else if (block.kind === 'code') body.push(`<pre><code>${xml(block.code)}</code></pre>`)
        else {
          const path = await picture(block.src)
          const alt = xml(block.alt)
          if (path) body.push(`<figure><img src="${path}" alt="${alt}"/></figure>`)
          else if (/^https?:\/\//i.test(block.src))
            body.push(`<p><a href="${xml(block.src)}">${alt || '查看原图'}</a></p>`)
          else body.push(`<p>［${alt || '插图无法加载'}］</p>`)
        }
      }
      addPage(`c${chapter.index}`, chapter.title, body.join('\n'))
    }
  }

  const volumes = book.volumes
    .filter((volume) => volume.chapters.length)
    .map(
      (volume) => `<li><span>${xml(volume.name)}</span><ol>${tocItems(volume.chapters)}</ol></li>`,
    )
    .join('')
  files['nav.xhtml'] = page(
    '目录',
    `<nav epub:type="toc"><h1>目录</h1><ol>${tocItems(book.looseChapters)}${volumes}</ol></nav>`,
  )
  // macOS Quick Look 还需要 EPUB 2 的封面图片 ID，不能只标记 EPUB 3 的 cover-image。
  files['content.opf'] =
    strToU8(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${xml(book.id)}</dc:identifier><dc:title>${xml(book.name)}</dc:title><dc:language>zh-CN</dc:language>
${book.author ? `<dc:creator>${xml(book.author)}</dc:creator>` : ''}
${book.intro ? `<dc:description>${xml(book.intro)}</dc:description>` : ''}
${coverId ? `<meta name="cover" content="${coverId}"/>` : ''}
<meta property="dcterms:modified">${new Date(book.updatedAt).toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifest.join('')}</manifest>
<spine>${spine.join('')}</spine></package>`)
  const bytes = zipSync(files, { level: 3 })
  return { bytes, missing }
}
