const INVISIBLE_TEXT_RE = /(?:\u200b|\u200c|\u200d|\ufeff|\u034f|\u00ad|\u2800)+/g
const TRACKING_IMG_URL_RE =
  /(?:^|[/.?_-])(?:1x1|spacer|clear|blank|pixel|beacon)(?:\.[a-z0-9]+)?(?:[?#]|$)|feeds\.feedburner\.com\/~r\/|open\.substack\.com|\/track\/open|mailchi\.mp\/track|list-manage\.com\/track|pixel\.wp\.com|fls-na\.amazon/i

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'UL',
])

const RICH_LAYOUT_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
  'UL',
  'OL',
  'HR',
  'FIGURE',
])

const PRUNABLE_EMPTY_TAGS = new Set([
  'A',
  'ARTICLE',
  'BLOCKQUOTE',
  'DIV',
  'FIGCAPTION',
  'FIGURE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'OL',
  'P',
  'SECTION',
  'SPAN',
  'STRONG',
  'EM',
  'B',
  'I',
  'SMALL',
  'UL',
])

function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(INVISIBLE_TEXT_RE, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeCompareText(value: string): string {
  return cleanText(value)
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}

function parsePixelSize(value: string | null): number | null {
  if (!value) return null
  const trimmed = value.trim().replace(/px$/i, '')
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

function resolveUrl(raw: string | null, baseUrl?: string): string | null {
  const value = raw?.trim()
  if (!value) return null
  if (value.startsWith('#') || /^mailto:/i.test(value)) return value
  try {
    const parsed = baseUrl ? new URL(value, baseUrl) : new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

function hasMeaningfulContent(node: Element): boolean {
  if (node.querySelector('img, hr, pre, table')) return true
  return cleanText(node.textContent).length > 0
}

function directTableRows(table: HTMLTableElement): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = []
  for (const child of Array.from(table.children)) {
    if (child.tagName === 'TR') {
      rows.push(child as HTMLTableRowElement)
    } else if (
      child.tagName === 'THEAD' ||
      child.tagName === 'TBODY' ||
      child.tagName === 'TFOOT'
    ) {
      for (const grand of Array.from(child.children)) {
        if (grand.tagName === 'TR') {
          rows.push(grand as HTMLTableRowElement)
        }
      }
    }
  }
  return rows
}

function directRowCells(row: HTMLTableRowElement): HTMLTableCellElement[] {
  return Array.from(row.children).filter(
    (child): child is HTMLTableCellElement => child.tagName === 'TD' || child.tagName === 'TH',
  )
}

function isLayoutTable(table: HTMLTableElement): boolean {
  const role = (table.getAttribute('role') ?? '').trim().toLowerCase()
  if (table.getAttribute('data-layout') === 'true' || role === 'presentation' || role === 'none') {
    return true
  }
  // 内层已经包含嵌套表格或已解包的排版块：一定是排版容器
  if (table.querySelector('table, [data-rss-unwrapped="true"]')) {
    return true
  }

  const hasHeader = Boolean(
    Array.from(table.children).some((child) => child.tagName === 'THEAD') ||
    directTableRows(table).some((row) => directRowCells(row).some((cell) => cell.tagName === 'TH')),
  )

  const rows = directTableRows(table)
  const nonEmptyRows = rows.filter((row) =>
    directRowCells(row).some((cell) => hasMeaningfulContent(cell)),
  )
  if (nonEmptyRows.length === 0) {
    return true
  }

  // 有表头时，仅在明显是单列包装或包含复杂正文块（标题/代码块/长段落）时按排版表处理
  const maxCols = Math.max(
    0,
    ...nonEmptyRows.map((row) => directRowCells(row).filter(hasMeaningfulContent).length),
  )
  if (maxCols <= 1) {
    return true
  }

  if (!hasHeader) {
    // 无表头且只有 1 行：常见于 Newsletter 顶栏、图文卡片或分栏条
    if (nonEmptyRows.length <= 1) {
      return true
    }
    for (const row of nonEmptyRows) {
      for (const cell of directRowCells(row)) {
        if (Array.from(cell.querySelectorAll('*')).some((el) => RICH_LAYOUT_TAGS.has(el.tagName))) {
          return true
        }
        if (cell.querySelectorAll('p, div').length >= 2) {
          return true
        }
        if (cell.querySelector('img') && cleanText(cell.textContent).length > 60) {
          return true
        }
      }
    }
  }

  return false
}

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((child) => BLOCK_TAGS.has(child.tagName))
}

function isStandaloneMediaCell(cell: Element): boolean {
  if (!cell.querySelector('img')) return false
  return cleanText(cell.textContent).length === 0
}

function unwrapLayoutTable(doc: Document, table: HTMLTableElement) {
  const wrapper = doc.createElement('div')
  wrapper.setAttribute('data-rss-unwrapped', 'true')

  const rows = directTableRows(table)
  for (const row of rows) {
    const cells = directRowCells(row).filter(hasMeaningfulContent)
    if (cells.length === 0) continue

    for (const cell of cells) {
      if (hasBlockChild(cell)) {
        const block = doc.createElement('div')
        block.setAttribute('data-rss-unwrapped', 'true')
        while (cell.firstChild) {
          block.appendChild(cell.firstChild)
        }
        wrapper.appendChild(block)
      } else if (isStandaloneMediaCell(cell)) {
        const media = doc.createElement('div')
        media.className = 'rss-media'
        while (cell.firstChild) {
          media.appendChild(cell.firstChild)
        }
        wrapper.appendChild(media)
      } else {
        const para = doc.createElement('p')
        while (cell.firstChild) {
          para.appendChild(cell.firstChild)
        }
        wrapper.appendChild(para)
      }
    }
  }

  if (wrapper.childNodes.length === 0) {
    table.remove()
  } else {
    table.replaceWith(wrapper)
  }
}

function cleanTextNodes(root: Element) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    nodes.push(current as Text)
    current = walker.nextNode()
  }
  for (const textNode of nodes) {
    if (textNode.parentElement?.closest('pre, code')) {
      continue
    }
    const raw = textNode.nodeValue ?? ''
    if (!raw) continue
    const cleaned = raw.replace(INVISIBLE_TEXT_RE, '')
    if (cleaned !== raw) {
      textNode.nodeValue = cleaned
    }
  }
}

function cleanImagesAndLinks(root: Element, baseUrl?: string) {
  let prevImgSrc = ''
  let prevImgParent: Node | null = null

  for (const img of Array.from(root.querySelectorAll('img'))) {
    const src = resolveUrl(img.getAttribute('src'), baseUrl)
    const width = parsePixelSize(img.getAttribute('width'))
    const height = parsePixelSize(img.getAttribute('height'))

    if (
      !src ||
      !/^https?:\/\//i.test(src) ||
      (width !== null && width <= 2) ||
      (height !== null && height <= 2) ||
      TRACKING_IMG_URL_RE.test(src)
    ) {
      img.remove()
      continue
    }

    // 避免懒加载占位与 <noscript> 还原出连续两张完全相同的图片
    if (src === prevImgSrc && img.parentNode === prevImgParent) {
      img.remove()
      continue
    }
    prevImgSrc = src
    prevImgParent = img.parentNode

    if (
      img.getAttribute('data-inline') !== 'true' &&
      ((width !== null && width > 2 && width <= 32 && (height === null || height <= 32)) ||
        (height !== null && height > 2 && height <= 32 && (width === null || width <= 32)))
    ) {
      img.setAttribute('data-inline', 'true')
    }

    img.setAttribute('src', src)
    img.removeAttribute('width')
    img.removeAttribute('height')
    img.setAttribute('loading', 'lazy')
    img.setAttribute('decoding', 'async')
    img.setAttribute('referrerpolicy', 'no-referrer')
  }

  for (const link of Array.from(root.querySelectorAll('a'))) {
    const href = resolveUrl(link.getAttribute('href'), baseUrl)
    if (!href) {
      const parent = link.parentNode
      if (parent) {
        while (link.firstChild) {
          parent.insertBefore(link.firstChild, link)
        }
        link.remove()
      }
      continue
    }
    link.setAttribute('href', href)
    if (/^https?:\/\//i.test(href)) {
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
    } else {
      link.removeAttribute('target')
      link.removeAttribute('rel')
    }
  }
}

function processTables(doc: Document, root: Element) {
  // 自底向上处理嵌套表格：内层排版表解包后，外层表格会自动感知并一起解包
  const tables = Array.from(root.querySelectorAll('table')).reverse()
  for (const table of tables) {
    if (!root.contains(table)) continue
    if (isLayoutTable(table)) {
      unwrapLayoutTable(doc, table)
      continue
    }
    // 真实数据表：清掉空行，包一层横向滚动容器
    for (const row of directTableRows(table)) {
      if (!directRowCells(row).some(hasMeaningfulContent)) {
        row.remove()
      }
    }
    if (directTableRows(table).length === 0) {
      table.remove()
      continue
    }
    table.removeAttribute('data-layout')
    const scrollWrap = doc.createElement('div')
    scrollWrap.className = 'rss-table-wrap'
    table.replaceWith(scrollWrap)
    scrollWrap.appendChild(table)
  }
}

function cleanLineBreaks(root: Element) {
  // 收敛连续 3 个及以上 <br>，去掉块首尾多余 <br>
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (el.tagName === 'PRE' || el.tagName === 'CODE') continue

    let brRun = 0
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName === 'BR') {
        brRun++
        if (brRun > 2) {
          child.remove()
        }
      } else if (child.nodeType === Node.TEXT_NODE && cleanText(child.nodeValue) === '') {
        // 忽略 <br> 之间的空白文本
      } else {
        brRun = 0
      }
    }

    if (BLOCK_TAGS.has(el.tagName)) {
      while (el.firstChild) {
        const node = el.firstChild
        if (node.nodeType === Node.TEXT_NODE && cleanText(node.nodeValue) === '') {
          node.remove()
          continue
        }
        if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR') {
          node.remove()
          continue
        }
        break
      }
      while (el.lastChild) {
        const node = el.lastChild
        if (node.nodeType === Node.TEXT_NODE && cleanText(node.nodeValue) === '') {
          node.remove()
          continue
        }
        if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR') {
          node.remove()
          continue
        }
        break
      }
    }
  }
}

function pruneEmptyNodes(root: Element) {
  // 自底向上移除空节点
  const elements = Array.from(root.querySelectorAll('*')).reverse()
  for (const el of elements) {
    if (!PRUNABLE_EMPTY_TAGS.has(el.tagName)) continue
    if (!hasMeaningfulContent(el)) {
      el.remove()
    }
  }
}

function collapseRedundantDivs(root: Element) {
  // 自底向上折叠无意义的纯包裹 div（保留 rss-table-wrap 和 rss-media）
  const divs = Array.from(root.querySelectorAll('div')).reverse()
  for (const div of divs) {
    if (div.classList.contains('rss-table-wrap') || div.classList.contains('rss-media')) {
      continue
    }
    const nonEmptyChildren = Array.from(div.childNodes).filter(
      (node) => node.nodeType !== Node.TEXT_NODE || cleanText(node.nodeValue) !== '',
    )
    if (nonEmptyChildren.length === 0) {
      div.remove()
      continue
    }
    const onlyChild = nonEmptyChildren.length === 1 ? nonEmptyChildren[0] : null
    if (
      onlyChild &&
      onlyChild.nodeType === Node.ELEMENT_NODE &&
      BLOCK_TAGS.has((onlyChild as Element).tagName)
    ) {
      div.replaceWith(onlyChild)
      continue
    }
    // 父级也是普通 div 时直接扁平化（避免 5 层嵌套 div）
    const parent = div.parentElement
    if (
      parent &&
      (parent === root ||
        (parent.tagName === 'DIV' && !parent.classList.contains('rss-table-wrap'))) &&
      hasBlockChild(div)
    ) {
      const frag = root.ownerDocument.createDocumentFragment()
      while (div.firstChild) {
        frag.appendChild(div.firstChild)
      }
      div.replaceWith(frag)
    }
  }
}

function cleanRedundantHorizontalRules(root: Element) {
  const hrs = Array.from(root.querySelectorAll('hr'))
  for (const hr of hrs) {
    let prev = hr.previousSibling
    while (prev && prev.nodeType === Node.TEXT_NODE && cleanText(prev.nodeValue) === '') {
      prev = prev.previousSibling
    }
    if (prev && prev.nodeType === Node.ELEMENT_NODE && (prev as Element).tagName === 'HR') {
      hr.remove()
    }
  }
  while (root.firstElementChild?.tagName === 'HR') {
    root.firstElementChild.remove()
  }
  while (root.lastElementChild?.tagName === 'HR') {
    root.lastElementChild.remove()
  }
}

function removeDuplicateLeadHeading(root: Element, title?: string) {
  if (!title) return
  const expected = normalizeCompareText(title)
  if (!expected) return
  const first = root.firstElementChild
  if (!first) return
  if (first.tagName === 'H1' || first.tagName === 'H2') {
    if (normalizeCompareText(first.textContent ?? '') === expected) {
      first.remove()
    }
  }
}

export interface RssHeading {
  id: string
  level: 2 | 3
  text: string
}

export interface PreparedRssArticle {
  html: string
  headings: RssHeading[]
  wordCount: number
  readingMinutes: number
}

function estimateWordCount(text: string): number {
  const cjk = text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0
  const latin =
    text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+/g)?.length ?? 0
  return cjk + latin
}

function extractHeadings(root: Element): RssHeading[] {
  const headings: RssHeading[] = []
  let seq = 0
  for (const el of Array.from(root.querySelectorAll('h2, h3'))) {
    const text = cleanText(el.textContent)
    if (!text) continue
    seq += 1
    const id = `rss-sec-${seq}`
    el.id = id
    headings.push({
      id,
      level: el.tagName === 'H2' ? 2 : 3,
      text,
    })
  }
  return headings
}

/**
 * 规整 RSS 文章正文 HTML 并提取目录锚点与阅读时长：
 * - 自动识别并解包邮件 Newsletter 的多层排版表格，保留真正的数据表格
 * - 清理追踪像素、空占位段、零宽字符、重复标题与多余分隔线
 * - 补全相对链接和图片地址，移除会破坏比例的固定宽高属性
 */
export function prepareRssArticle(
  html: string,
  options?: { title?: string; baseUrl?: string },
): PreparedRssArticle {
  if (!html.trim() || typeof DOMParser === 'undefined') {
    return { html, headings: [], wordCount: 0, readingMinutes: 0 }
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const root = doc.body

  cleanTextNodes(root)
  cleanImagesAndLinks(root, options?.baseUrl)
  processTables(doc, root)
  cleanLineBreaks(root)
  pruneEmptyNodes(root)
  collapseRedundantDivs(root)
  pruneEmptyNodes(root)
  cleanRedundantHorizontalRules(root)
  removeDuplicateLeadHeading(root, options?.title)

  for (const el of Array.from(root.querySelectorAll('[data-rss-unwrapped]'))) {
    el.removeAttribute('data-rss-unwrapped')
  }

  const headings = extractHeadings(root)
  const wordCount = estimateWordCount(root.textContent ?? '')
  const readingMinutes = wordCount > 0 ? Math.max(1, Math.round(wordCount / 360)) : 0

  return {
    html: root.innerHTML.trim(),
    headings,
    wordCount,
    readingMinutes,
  }
}

export function normalizeRssHtml(
  html: string,
  options?: { title?: string; baseUrl?: string },
): string {
  return prepareRssArticle(html, options).html
}
