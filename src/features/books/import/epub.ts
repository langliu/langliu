import { imageExtensionFromBytes, imageMimeForExt, type ImageExtension } from '~/lib/image-format'

/**
 * EPUB 解析：在浏览器里把一本 EPUB 拆成「书的信息 + 未分卷章节 + 分卷章节」。
 * 结果的结构和 TXT 导入保持一致，预览与导入流程可以共用。
 *
 * 几个约定：
 * - 正文按 OPF 里的 spine（阅读顺序）取，不按文件名排序：章节文件名不一定带顺序，
 *   被拆分过的章节还会共用一个文件。
 * - 章节标题以目录为准（EPUB 3 的 nav 或 EPUB 2 的 NCX），目录没列到的页面退回
 *   正文里的第一个标题。
 * - 分卷只认目录的第一层：第一层是分组的，里面的章节都归到这个组；第一层直接就是
 *   章节的不分卷。后台的未分卷章节排在所有分卷之前，所以正文开始前的零散页面
 *   （简介、扉页等）进未分卷，分卷之后才出现的顶层章节各自算一卷，阅读顺序才不会乱。
 */
import {
  formatCodeFence,
  isCodeFenceClose,
  parseCodeFenceOpen,
  sanitizeCodeLanguage,
} from '../blocks'
import {
  countBookImages,
  EPUB_IMAGE_SCHEME,
  extractEpubImageIds,
  formatBookImageMarkdown,
  BOOK_IMAGE_MAX_BYTES,
  sanitizeImageAlt,
} from '../images'
import { countWords } from '../word-count'
import { cnNum, MAX_CHAPTER_CHARS, type SplitChapter, type SplitVolume } from './txt-split'
import { readZip, type ZipReader } from './zip'

/** 封面走的是封面上传那条路，格式和大小都跟它的限制保持一致 */
const COVER_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
])
const COVER_MAX_BYTES = 2 * 1024 * 1024
/** 小于这个大小的多半是占位图或图标，不像封面 */
const COVER_MIN_BYTES = 512
/** 小于这个大小的插图多半是 1x1 透明占位像素 */
const MIN_IMAGE_BYTES = 100
/** 占位符替换为 /novel-images/<uuid>.<ext> 后每张图多占的字符数预估 */
const IMAGE_URL_GROWTH = 48
/** 和服务端的章节标题、分卷名称、作者、简介上限一致 */
const MAX_TITLE_CHARS = 200
const MAX_VOLUME_NAME_CHARS = 100
const MAX_AUTHOR_CHARS = 50
const MAX_INTRO_CHARS = 2000
/** 字体混淆也会写进 encryption.xml，只有此外的算法才算 DRM */
const FONT_OBFUSCATION = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
])
/** 超过单章上限的章节退回按字数切分时，每段的目标字数 */
const FALLBACK_PIECE_CHARS = 20000
/** 分卷自己的页面不超过这个字数时，不成章，并进这一卷的第一章 */
const VOLUME_PAGE_CHARS = 200
/** 目录没列到的页面只剩这几个字时（题词、「完」），不算章节 */
const ORNAMENT_WORDS = 10
/** 图片加不到这么多字的说明，算插图页（没列进目录时并入所属章节） */
const CAPTION_CHARS = 200
/** 整本书不到这么多字，就当它没有可导入的文字 */
const MIN_BOOK_WORDS = 500
/** 标题只看正文开头这几行，再往后的标题元素只是小节标题 */
const HEADING_SCAN_LINES = 2
/** 比这还长的「标题」多半是误标成标题的正文，不当标题用 */
const MAX_HEADING_CHARS = 80

const ELEMENT_NODE = 1
const TEXT_NODE = 3
const SHOW_TEXT = 4
const DOCUMENT_POSITION_FOLLOWING = 4

const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'body',
  'center',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'html',
  'legend',
  'li',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'caption',
  'tr',
  'td',
  'th',
  'thead',
  'tbody',
  'tfoot',
  'ul',
])
const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
/** 这些元素里的文字不算正文。rt / rp 是注音，留着会和原字重复 */
const SKIP_TAGS = new Set([
  'script',
  'style',
  'title',
  'head',
  'meta',
  'link',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'svg',
  'canvas',
  'map',
  'area',
  'audio',
  'video',
  'rt',
  'rp',
  'input',
  'select',
  'textarea',
  'button',
  'datalist',
  'option',
])
/** 目录没列到的页面，凭内容猜个叫得出口的名字，总比文件名强 */
const COPYRIGHT_PAGE = /版权|Copyright|©|出版社|出版发行|ISBN|图书在版编目/i
const FRONT_MATTER_NAMES: [RegExp, string][] = [
  [/内容简介|内容介绍|编辑推荐|作者简介/, '简介'],
  [COPYRIGHT_PAGE, '版权页'],
]
/** 盗版书开头结尾常带一页卖书公众号的广告 */
const AD_PAGE_PATTERN = /微信公众号|扫码关注|免费电子书|关注公众号|提取码|更多精品/
/** 纸书目录排过来的一行：标题、一串引导点、页码 */
const TOC_LINE = /^(.{1,80}?)[·.…]{3,}\s*(?:\d+|[ivxlc]+)$/i

const CJK = '\\u2e80-\\u9fff\\uac00-\\ud7af\\uf900-\\ufaff'
/** 中文标点和弯引号 */
const CJK_PUNCTUATION = '\\u3000-\\u303f\\uff00-\\uffef\\u2014\\u2026\\u2018-\\u201d'
const CJK_CLASS = `[${CJK}${CJK_PUNCTUATION}]`
const CJK_PUNCTUATION_CLASS = `[${CJK_PUNCTUATION}]`
/** 转换工具常在中文标点旁边留下空格（“您回来啦？” 织女）；两个汉字之间的空格多半是有意排的，不动 */
const SPACE_BEFORE_PUNCTUATION = new RegExp(`(?<=${CJK_CLASS}) +(?=${CJK_PUNCTUATION_CLASS})`, 'g')
const SPACE_AFTER_PUNCTUATION = new RegExp(`(?<=${CJK_PUNCTUATION_CLASS}) +(?=${CJK_CLASS})`, 'g')
const INVISIBLE_CHARS = /[\u200b-\u200d\ufeff]+/g
const SPACES = /\s+/g
const DECLARED_ENCODING = /encoding\s*=\s*["']([\w-]+)["']/i
const CHAPTER_NUMERAL = /第([0-9零〇一二三四五六七八九十百千万两]+)(?=[章节回卷部集话])/g
const PUNCTUATION = /[\s\p{P}\p{S}]+/gu

type EpubImage = {
  id: string
  blob: Blob
  type: string
  ext: ImageExtension
  size: number
}

export type EpubBook = {
  title: string
  author: string
  intro: string
  cover: Blob | null
  /** 找到了封面却用不了时，说明原因 */
  coverNote: string | null
  loose: SplitChapter[]
  volumes: SplitVolume[]
  /** 章节正文中通过 epub-img:<id> 引用的插图，导入时上传到对象存储并替换 */
  images: Record<string, EpubImage>
  warnings: string[]
}

type ManifestItem = {
  id: string
  path: string
  mediaType: string
  properties: string[]
  /** EPUB 2 时代 Adobe 工具标记封面的写法 */
  markedCover: boolean
}

/** 目录里的一个条目，已经摊平并记下了层级 */
type TocEntry = {
  label: string
  path: string | null
  fragment: string | null
  /** 0 = 目录第一层 */
  depth: number
  /** 所在的第一层分组的名字；自己就在第一层时为 null */
  section: string | null
  /** 第一层和它之间各层分组的名字（「第一幕」下的场次），已经连成一串 */
  ancestry: string
  /** 同一卷里有重名的章节，需要带上上级的名字才分得开 */
  disambiguate: boolean
  /** 没有下级 */
  leaf: boolean
  /** 目录项指错了位置时：按这个标题文字（已经规范化）在文件里重新找锚点 */
  anchorText: string | null
}

type RawLine = {
  text: string
  heading: boolean
  image?: boolean
  code?: boolean
  codeLine?: boolean
  codeLang?: string
}

type PendingImageSource =
  | { kind: 'zip'; zipPath: string }
  | { kind: 'data'; bytes: Uint8Array<ArrayBuffer> }

export async function parseEpub(
  buffer: ArrayBuffer,
  onProgress?: (done: number, total: number) => void,
): Promise<EpubBook> {
  const zip = readZip(buffer)
  await assertNotEncrypted(zip)

  const opfPath = await findPackagePath(zip)
  const opf = await loadDoc(zip, opfPath)
  const metadata = first(all(opf, 'metadata')) ?? opf
  const items = all(first(all(opf, 'manifest')) ?? opf, 'item')
    .map((element) => parseItem(element, dirOf(opfPath)))
    .filter((item): item is ManifestItem => item !== null)

  const toc = await loadToc(zip, opf, items)
  // 目录里的路径有的写错了目录，按文件名再找一次
  for (const entry of toc) {
    if (entry.path) {
      entry.path = zip.locate(entry.path) ?? entry.path
    }
  }
  const tocLabels = new Set(toc.map((entry) => labelKey(entry.label)).filter(Boolean))
  const tocByPath = new Map<string, TocEntry[]>()
  for (const entry of toc) {
    if (entry.path) {
      const list = tocByPath.get(entry.path.toLowerCase()) ?? []
      list.push(entry)
      tocByPath.set(entry.path.toLowerCase(), list)
    }
  }

  // 容忍重复 ID，与原来的 find 一样取首个条目。
  const manifest = new Map<string, ManifestItem>()
  for (const item of items) {
    if (!manifest.has(item.id)) manifest.set(item.id, item)
  }
  const spine = all(first(all(opf, 'spine')) ?? opf, 'itemref')
    .map((element) => {
      const id = element.getAttribute('idref')
      return id === null ? undefined : manifest.get(id)
    })
    .filter((item): item is ManifestItem => item !== undefined)

  const warnings: string[] = []
  const bookTitle = normalize(cleanLabel(first(all(metadata, 'title'))?.textContent ?? ''))
  const cover = await extractCover(zip, opf, items)
  const coverEntryKey = cover.entryPath?.toLowerCase() ?? null

  const imageSources = new Map<string, PendingImageSource>()
  const imageIdBySourceKey = new Map<string, string>()
  let nextImageSeq = 0

  const registerImageElement = (element: Element, fileDir: string): string | null => {
    const rawHref = readImageHref(element)
    if (!rawHref) {
      return null
    }
    const alt = cleanImageAlt(attr(element, 'alt') ?? attr(element, 'title'))

    if (rawHref.startsWith('data:')) {
      const bytes = decodeDataImage(rawHref)
      if (!bytes || bytes.byteLength < MIN_IMAGE_BYTES) {
        return null
      }
      const existing = imageIdBySourceKey.get(rawHref)
      if (existing) {
        return formatBookImageMarkdown(`${EPUB_IMAGE_SCHEME}${existing}`, alt)
      }
      const id = `img-${++nextImageSeq}`
      imageIdBySourceKey.set(rawHref, id)
      imageSources.set(id, { kind: 'data', bytes })
      return formatBookImageMarkdown(`${EPUB_IMAGE_SCHEME}${id}`, alt)
    }

    if (/^(?:https?:|mailto:|javascript:|#)/i.test(rawHref)) {
      return null
    }
    const cleanHref = (rawHref.split('#')[0] ?? '').split('?')[0] ?? ''
    if (!cleanHref) {
      return null
    }
    const resolved = resolvePath(fileDir, cleanHref)
    const zipPath = zip.locate(resolved)
    if (!zipPath) {
      return null
    }
    const key = `zip:${zipPath.toLowerCase()}`
    let id = imageIdBySourceKey.get(key)
    if (!id) {
      id = `img-${++nextImageSeq}`
      imageIdBySourceKey.set(key, id)
      imageSources.set(id, { kind: 'zip', zipPath })
    }
    return formatBookImageMarkdown(`${EPUB_IMAGE_SCHEME}${id}`, alt)
  }

  const isOnlyCoverImages = (content: string): boolean => {
    if (!coverEntryKey) {
      return false
    }
    const ids = extractEpubImageIds(content)
    if (ids.length === 0) {
      return false
    }
    return ids.every((id) => {
      const source = imageSources.get(id)
      return source?.kind === 'zip' && source.zipPath.toLowerCase() === coverEntryKey
    })
  }

  /**
   * 按目录把每个正文文件切开、归到卷里。有的目录项锚点落空，或者落到的位置上看不到目录名
   * （多半是目录写错了文件）：先记下来，按标题文字另找位置后整体重排一遍
   */
  const assemble = async (report: boolean) => {
    const tocByPath = new Map<string, TocEntry[]>()
    for (const entry of toc) {
      if (entry.path) {
        const key = entry.path.toLowerCase()
        const list = tocByPath.get(key) ?? []
        list.push(entry)
        tocByPath.set(key, list)
      }
    }
    const loose: SplitChapter[] = []
    const volumes: SplitVolume[] = []
    const byName = new Map<string, SplitVolume>()
    // 每种标题文字出现在哪些文件里（同一个文件里出现两次记两个）
    const headingFiles = new Map<string, string[]>()
    // 锚点落空、或者指错了地方的目录项
    const doubtful = new Set<TocEntry>()
    // 未列进目录的卷前彩插/插图页合并为一章
    // 目录没列到的文件跟着它前面的卷走；还没出现过卷时进未分卷
    let current: SplitVolume | null = null
    // 最近放进去的那一章，以及它所在的列表；目录没列到的文件可能要接在它后面
    let lastPlaced: Placed | null = null
    // 赋值都在闭包里，循环体里直接读会被收窄成 never，所以经函数读
    const last = (): Placed | null => lastPlaced
    // 分组自己的页面（卷首页、幕首页）里零星的几行字，并进这一组接下来的第一章；
    // 没有分卷的分组用空字符串做键
    const volumePageText = new Map<string, { name: string; content: string }>()
    let unresolved = 0

    // 正文开始前目录没列到、也叫不出名字的几页（扉页、作者介绍）合成一章
    let frontMatter: SplitChapter | null = null
    const place = (chapter: SplitChapter, volumeName: string | null, listed: boolean) => {
      if (chapter !== frontMatter) {
        frontMatter = null
      }
      if (volumeName === null) {
        const merged = withPageText('', chapter)
        if (!isWeakLabel(merged.title) && !prefixed.has(chapter)) {
          sectionLead = merged.title
        }
        loose.push(merged)
        lastPlaced = { chapter: merged, container: loose, listed }
        return
      }
      chapter = withPageText(volumeName, chapter)
      if (!isWeakLabel(chapter.title) && !prefixed.has(chapter)) {
        sectionLead = chapter.title
      }
      let volume = byName.get(volumeName)
      if (!volume) {
        volume = { name: volumeName, chapters: [] }
        byName.set(volumeName, volume)
        volumes.push(volume)
      }
      volume.chapters.push(chapter)
      current = volume
      lastPlaced = { chapter, container: volume.chapters, listed }
    }

    /** 章节标题页只有一张图、一个标题时正文是空的：照样先放进去占位，
     * 让后面目录没列到的文件能接上，最后再清掉还是空的 */
    const withPageText = (key: string, chapter: SplitChapter) => {
      if (chapter.content === '') {
        return chapter
      }
      const head = volumePageText.get(key)
      if (head === undefined) {
        return chapter
      }
      volumePageText.delete(key)
      // 章节首页上的「第一部分」就是章名；后面接上来的文件只认出个序号时用它
      const title = isWeakLabel(chapter.title) ? head.name || chapter.title : chapter.title
      const text =
        normalize(head.content) === normalize(title)
          ? chapter.content
          : `${head.content}\n${chapter.content}`
      return makeChapter(title, text)
    }

    // 上面的赋值都发生在闭包里，直接读 current 会被类型收窄成 never
    const currentName = () => current?.name ?? null

    // 最近一章的正式章名（后面接上来的小节只有序号时，章名从这儿取）
    let sectionLead = ''
    const prefixed = new Set<SplitChapter>()

    /** 接在上一章后面；接上以后超过单章上限的，多的部分另起一章 */
    const appendToPrevious = (content: string) => {
      const placed = lastPlaced
      if (!placed) {
        return
      }
      const previous = placed.chapter
      const merged = [previous.content, content].filter(Boolean).join('\n')
      if (merged.length + countBookImages(merged) * IMAGE_URL_GROWTH <= MAX_CHAPTER_CHARS) {
        previous.content = merged
        previous.wordCount = countWords(merged)
        return
      }
      const container = placed.container
      for (const piece of splitOversized(
        makeChapter(`${previous.title}（续）`, content),
        warnings,
      )) {
        container.push(piece)
        lastPlaced = { chapter: piece, container, listed: true }
      }
    }

    for (let i = 0; i < spine.length; i++) {
      if (report) {
        onProgress?.(i, spine.length)
      }
      const item = spine[i]
      // 目录页自己不是正文
      if (item.properties.includes('nav')) {
        continue
      }
      const name = zip.locate(item.path)
      if (!name || !isHtml(item, name)) {
        continue
      }
      const doc = await loadDoc(zip, name)
      if (looksLikeTocPage(doc, tocLabels)) {
        continue
      }

      const root = first(all(doc, 'body')) ?? doc.documentElement
      const fileDir = dirOf(name)
      const onImage = (element: Element) => registerImageElement(element, fileDir)
      for (const heading of Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
        const text = labelKey(cleanLine(heading.textContent ?? ''))
        if (text && text.length <= MAX_TITLE_CHARS) {
          const files = headingFiles.get(text) ?? []
          files.push(name)
          headingFiles.set(text, files)
        }
      }

      const { plans, missing } = planSegments(doc, root, tocByPath.get(name.toLowerCase()) ?? [])
      for (const entry of missing) {
        doubtful.add(entry)
      }

      const emit = (chapter: SplitChapter | null, entry: TocEntry, lines: RawLine[]) => {
        if (!chapter) {
          return
        }
        const hasImages = countBookImages(chapter.content) > 0
        if (
          entry.anchorText === null &&
          !isWeakLabel(entry.label) &&
          !isNumberOnly(entry.label) &&
          !startsWithLabel(lines, entry.label)
        ) {
          doubtful.add(entry)
        }
        const volumeName = volumeNameOf(entry, volumes.length)
        if (chapter.content === '') {
          place(chapter, volumeName, true)
          return
        }
        // 分组自己的页面多半只有卷名、副标题或卷插图，留给这一组接下来的第一章；
        // 目录里明确的叶子插图页（彩插、地图等）单独成章，不丢弃
        const bare =
          !hasImages &&
          (normalize(chapter.content) === normalize(chapter.title) ||
            countWords(chapter.content) <= ORNAMENT_WORDS)
        const volumeIntro =
          !entry.leaf &&
          (chapter.content.length <= VOLUME_PAGE_CHARS ||
            (hasImages && countWords(chapter.content) <= VOLUME_PAGE_CHARS))
        if (volumeIntro || (bare && chapter.content.length <= VOLUME_PAGE_CHARS)) {
          const key = volumeName ?? ''
          const earlier = volumePageText.get(key)
          volumePageText.set(key, {
            name: volumeName ?? chapter.title,
            content: [earlier?.content, chapter.content].filter(Boolean).join('\n'),
          })
          // 后面再来的文件是新的一组，不能接到上一章上
          lastPlaced = null
          return
        }
        for (const piece of splitOversized(chapter, warnings)) {
          place(piece, volumeName, true)
        }
      }

      if (plans.length === 0) {
        // 目录没列到（或锚点全部失效）的文件
        const lines = stripTocEcho(extractWhole(root, onImage), tocLabels)
        const chapter = buildChapter(lines, null, baseName(name))
        // 只有一句题词、一个「完」字的页面不算章节；卖书公众号的广告页也不要
        const words = chapter ? countWords(chapter.content) : 0
        const chapterImageCount = chapter ? countBookImages(chapter.content) : 0
        if (chapter && AD_PAGE_PATTERN.test(chapter.content) && words <= 400) {
          continue
        }
        // 仅含封面图的未收录封面页不重复导入为章节（封面已单独提取）
        if (chapter && words <= ORNAMENT_WORDS && isOnlyCoverImages(chapter.content)) {
          continue
        }
        if (chapter && (words > ORNAMENT_WORDS || chapterImageCount > 0)) {
          const placed = last()
          const previous = placed?.listed ? placed.chapter : null
          if (
            chapterImageCount === 0 &&
            (!placed || placed.chapter === frontMatter) &&
            isTitlePage(lines, bookTitle)
          ) {
            // 扉页：只有书名、作者、出版社几行
            continue
          }
          if (chapterImageCount > 0 && words <= CAPTION_CHARS) {
            // 独立插图页（含少量图注）：
            // - 已进入正文且没有新章标题时并入上一章，保持图文连续；
            // - 位于正文之前的彩插合并到卷前「插图」章
            if (placed && isContinuation(lines, placed.chapter, name)) {
              appendToPrevious(chapter.content)
            } else if (!placed || placed.chapter === frontMatter) {
              if (frontMatter) {
                if (frontMatter.title === '扉页' && words === 0) {
                  frontMatter.title = '插图'
                }
                frontMatter.content = [frontMatter.content, chapter.content]
                  .filter(Boolean)
                  .join('\n')
                frontMatter.wordCount = countWords(frontMatter.content)
              } else {
                const firstTextLine = lines.find((line) => !line.image && !line.code)?.text ?? ''
                chapter.title =
                  chapter.title === baseName(name)
                    ? clip(firstTextLine, 40) || '插图'
                    : chapter.title
                place(chapter, currentName(), false)
                frontMatter = chapter
              }
            } else {
              const firstTextLine = lines.find((line) => !line.image && !line.code)?.text ?? ''
              if (chapter.title === baseName(name)) {
                chapter.title = clip(firstTextLine, 40) || '插图'
              }
              place(chapter, currentName(), false)
            }
          } else if (previous && isContinuation(lines, previous, name)) {
            // 目录名只是序号、后面接上来的正文第一行才是「第一部分」这样的章名
            const lead = isWeakLabel(previous.title) ? chapterLead(chapter) : null
            if (lead) {
              previous.title = lead.title
              chapter.content = lead.content
              chapter.wordCount = countWords(lead.content)
            }
            appendToPrevious(chapter.content)
          } else {
            const named =
              chapter.title === baseName(name) ? guessFrontMatterName(lines) : chapter.title
            // 正文开始前目录没列到的页面（扉页、作者介绍）：前后几页合成一章
            if (!named && (!placed || placed.chapter === frontMatter)) {
              const total = (frontMatter?.wordCount ?? 0) + words
              const title = total >= 100 ? '前言' : chapterImageCount > 0 ? '插图' : '扉页'
              if (frontMatter) {
                frontMatter.title = title
                frontMatter.content = [frontMatter.content, chapter.content]
                  .filter(Boolean)
                  .join('\n')
                frontMatter.wordCount = countWords(frontMatter.content)
              } else {
                chapter.title = title
                place(chapter, currentName(), false)
                frontMatter = chapter
              }
            } else {
              // 整个文件算一章，跟着前面的卷走
              chapter.title = named || chapter.title
              // 「一」「二」这样的小节名接在上一章后面
              if (chapter.title && isWeakLabel(chapter.title)) {
                chapter.title = joinLabel(sectionLead, chapter.title)
                prefixed.add(chapter)
              }
              // 目录没收录的一小段（作者生卒年之类）：标题用第一行，不用文件名
              if (chapter.title === baseName(name) && words <= 30) {
                const firstTextLine = lines.find((line) => !line.image && !line.code)?.text ?? ''
                if (firstTextLine) {
                  chapter.title = clip(firstTextLine, 40)
                }
              }
              for (const piece of splitOversized(chapter, warnings)) {
                place(piece, currentName(), false)
              }
            }
          }
        }
      } else {
        const anchors = new Map<Element, number>()
        plans.forEach((plan, index) => {
          if (plan.anchor) {
            anchors.set(plan.anchor, index)
          }
        })
        const segments = extract(root, anchors, onImage).map((lines) =>
          stripTocEcho(lines, tocLabels),
        )
        const chapters = mergeShadowChapters(
          segments.map((lines, index) => ({
            lines,
            chapter: buildChapter(lines, plans[index]?.entry ?? null, baseName(name)),
          })),
          plans,
        )
        chapters.forEach(({ lines, chapter }, index) => {
          const plan = plans[index]
          if (chapter && plan) {
            emit(chapter, plan.entry, lines)
          }
        })
      }
    }
    if (report) {
      onProgress?.(spine.length, spine.length)
    }

    // 留到最后的零星文字或卷插图（这一组再没有别的章节），自己成一章
    for (const [key, page] of volumePageText) {
      const hasImages = countBookImages(page.content) > 0
      // 只剩一个标题、几行题词且不含插图的（章节首页）：不要
      if (
        !hasImages &&
        (normalize(page.content) === normalize(page.name) ||
          countWords(page.content) <= ORNAMENT_WORDS)
      ) {
        continue
      }
      if (key === '') {
        loose.push(makeChapter(page.name, page.content))
      } else {
        const volume = { name: key, chapters: [makeChapter(page.name, page.content)] }
        byName.set(key, volume)
        volumes.push(volume)
      }
    }

    // 占位的空章节到最后也没等来正文或插图，去掉
    const keep = (chapter: SplitChapter) => chapter.content !== ''
    const keptLoose = loose.filter(keep)
    const keptVolumes = volumes
      .map((volume) => ({ ...volume, chapters: volume.chapters.filter(keep) }))
      .filter((volume) => volume.chapters.length > 0)
    return {
      loose: keptLoose,
      volumes: keptVolumes,
      unresolved,
      doubtful,
      headingFiles,
    }
  }

  // 注释页里按章名列出的标题，和章名一字不差
  const notesFiles = new Set(
    toc
      .filter((entry) => NOTES_LABEL.test(entry.label.trim()))
      .flatMap((entry) => (entry.path ? [entry.path.toLowerCase()] : [])),
  )

  let result = await assemble(true)
  if (result.doubtful.size > 0) {
    let moved = 0
    for (const entry of result.doubtful) {
      if (isWeakLabel(entry.label) || isNumberOnly(entry.label)) {
        continue
      }
      const text = labelKey(entry.label)
      const files = result.headingFiles.get(text)
      // 整本书里只有一处同名标题才敢挪过去；注释页里的同名标题不算
      const file = first(files ?? [])
      if (!file || files?.length !== 1 || notesFiles.has(file.toLowerCase())) {
        continue
      }
      entry.path = file
      entry.fragment = null
      entry.anchorText = text
      moved++
    }
    if (moved > 0) {
      result = await assemble(false)
    }
  }
  const { unresolved } = result
  let { loose, volumes } = result

  // 仅解压并校验最终保留章节实际引用的插图
  const referencedIds = new Set<string>()
  for (const chapter of loose.concat(...volumes.map((volume) => volume.chapters))) {
    for (const id of extractEpubImageIds(chapter.content)) {
      referencedIds.add(id)
    }
  }

  const images: Record<string, EpubImage> = {}
  const droppedIds = new Set<string>()
  let unsupportedImages = 0
  let oversizedImages = 0

  for (const id of referencedIds) {
    const source = imageSources.get(id)
    if (!source) {
      droppedIds.add(id)
      continue
    }
    let bytes: Uint8Array<ArrayBuffer>
    try {
      bytes = source.kind === 'zip' ? await zip.bytes(source.zipPath) : source.bytes
    } catch {
      droppedIds.add(id)
      continue
    }
    if (bytes.byteLength < MIN_IMAGE_BYTES) {
      droppedIds.add(id)
      continue
    }
    if (bytes.byteLength > BOOK_IMAGE_MAX_BYTES) {
      oversizedImages++
      droppedIds.add(id)
      continue
    }
    const ext = imageExtensionFromBytes(bytes)
    if (!ext) {
      unsupportedImages++
      droppedIds.add(id)
      continue
    }
    const type = imageMimeForExt(ext)
    images[id] = {
      id,
      blob: new Blob([bytes], { type }),
      type,
      ext,
      size: bytes.byteLength,
    }
  }

  if (droppedIds.size > 0) {
    const pruneChapter = (chapter: SplitChapter): SplitChapter | null => {
      const cleaned = stripDroppedPlaceholders(chapter.content, droppedIds)
      if (!cleaned) {
        return null
      }
      return makeChapter(chapter.title, cleaned)
    }
    loose = loose.map(pruneChapter).filter((chapter): chapter is SplitChapter => chapter !== null)
    volumes = volumes
      .map((volume) => ({
        ...volume,
        chapters: volume.chapters
          .map(pruneChapter)
          .filter((chapter): chapter is SplitChapter => chapter !== null),
      }))
      .filter((volume) => volume.chapters.length > 0)
  }

  const chapters = loose.concat(...volumes.map((volume) => volume.chapters))
  const words = chapters.reduce((sum, chapter) => sum + chapter.wordCount, 0)
  const importedImageCount = Object.keys(images).length
  const boilerplateOnly = chapters.every(
    (chapter) => chapter.wordCount < 20 || COPYRIGHT_PAGE.test(chapter.content),
  )
  if (words < MIN_BOOK_WORDS && boilerplateOnly && importedImageCount === 0) {
    throw new Error('这本书里没有找到可导入的正文或插图')
  }
  if (unresolved > 0) {
    warnings.push(`有 ${unresolved} 个目录项在正文里找不到位置，已跳过。`)
  }
  if (unsupportedImages > 0) {
    warnings.push(`有 ${unsupportedImages} 张插图格式不支持，已跳过。`)
  }
  if (oversizedImages > 0) {
    warnings.push(`有 ${oversizedImages} 张插图超过 10MB，已跳过。`)
  }

  return {
    title: cleanLabel(first(all(metadata, 'title'))?.textContent ?? ''),
    author: clip(readAuthor(metadata), MAX_AUTHOR_CHARS),
    intro: clip(plainText(first(all(metadata, 'description'))?.textContent ?? ''), MAX_INTRO_CHARS),
    cover: cover.cover,
    coverNote: cover.note,
    loose,
    volumes,
    images,
    warnings,
  }
}

/* ---------- 文档读取与查找 ---------- */

/** 先按 XML 解析，命名空间和自闭合标签都准；碰上手写出错的文件再放宽成 HTML */
async function loadDoc(zip: ZipReader, name: string): Promise<Document> {
  const source = decodeXml(await zip.bytes(name))
  const xml = new DOMParser().parseFromString(source, 'application/xml')
  if (!xml.querySelector('parsererror')) {
    return xml
  }
  return new DOMParser().parseFromString(source, 'text/html')
}

/** XHTML、OPF 这些 XML 文件开头会声明编码：先看 BOM，再看声明，最后才按 UTF-8 */
function decodeXml(bytes: Uint8Array): string {
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes)
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes)
    }
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  const label = DECLARED_ENCODING.exec(head)?.[1]
  if (label && !/^utf-?8$/i.test(label)) {
    try {
      return new TextDecoder(label).decode(bytes)
    } catch {
      // 不认识的编码名，按 UTF-8 处理
    }
  }
  return new TextDecoder().decode(bytes)
}

/**
 * 不带命名空间前缀的小写元素名：XML 解析出来是 dc:title，放宽成 HTML 后是 DC:TITLE，
 * 统一成 title，两种解析结果都能用同一套查找。
 */
function nameOf(element: Element): string {
  return (element.localName || element.tagName).split(':').pop()?.toLowerCase() ?? ''
}

function all(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter((el) => nameOf(el) === name)
}

function first<T>(list: T[]): T | undefined {
  return list[0]
}

/** XML 区分属性名大小写（NCX 写 Algorithm，OPF 写 algorithm），两种写法都认 */
function attr(element: Element | null | undefined, name: string): string | null {
  if (!element) {
    return null
  }
  return element.getAttribute(name) ?? element.getAttribute(name.toLowerCase())
}

/** 最近的、名字匹配的祖先元素 */
function nearestAncestor(element: Element | null, name: string): Element | null {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    if (nameOf(node) === name) {
      return node
    }
  }
  return null
}

async function assertNotEncrypted(zip: ZipReader) {
  const name = zip.find('META-INF/encryption.xml')
  if (!name) {
    return
  }
  const doc = await loadDoc(zip, name)
  const encrypted = all(doc, 'encryptionmethod').some((method) => {
    const algorithm = attr(method, 'Algorithm')
    return algorithm !== null && !FONT_OBFUSCATION.has(algorithm)
  })
  if (encrypted) {
    throw new Error('这本 EPUB 带有 DRM 加密，无法导入')
  }
}

async function findPackagePath(zip: ZipReader): Promise<string> {
  const container = zip.find('META-INF/container.xml')
  if (container) {
    const doc = await loadDoc(zip, container)
    const rootfiles = all(doc, 'rootfile')
    const preferred =
      rootfiles.find((file) => attr(file, 'media-type') === 'application/oebps-package+xml') ??
      first(rootfiles)
    const path = attr(preferred, 'full-path')
    if (path) {
      return resolvePath('', path)
    }
  }
  // 没有 container.xml 的野包：按常见位置找 OPF
  const found = ['content.opf', 'OEBPS/content.opf', 'package.opf'].find((guess) => zip.find(guess))
  if (!found) {
    throw new Error('这不是有效的 EPUB 文件')
  }
  return found
}

function parseItem(element: Element, baseDir: string): ManifestItem | null {
  const href = attr(element, 'href')
  if (!href) {
    return null
  }
  return {
    id: attr(element, 'id') ?? '',
    path: resolvePath(baseDir, href.split('#')[0] ?? ''),
    mediaType: (attr(element, 'media-type') ?? '').toLowerCase(),
    properties: (attr(element, 'properties') ?? '').toLowerCase().split(/\s+/),
    markedCover: attr(element, 'cover') === 'true',
  }
}

function isHtml(item: ManifestItem, name: string): boolean {
  return (
    item.mediaType === 'application/xhtml+xml' ||
    item.mediaType === 'text/html' ||
    /\.(x?html?|htm)$/i.test(name)
  )
}

/* ---------- 路径 ---------- */

function dirOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

/** 去掉扩展名的文件名，兜底当章节标题用 */
function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '') || path
}

/** EPUB 内部的链接都是相对于当前文件的相对路径 */
function resolvePath(baseDir: string, href: string): string {
  const parts = href.startsWith('/') ? [] : baseDir.split('/').filter(Boolean)
  for (const segment of href.split('/')) {
    if (segment === '' || segment === '.') {
      continue
    }
    if (segment === '..') {
      parts.pop()
    } else {
      parts.push(decodePart(segment))
    }
  }
  return parts.join('/')
}

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/* ---------- 目录 ---------- */

type TocNode = { label: string; href: string | null; children: TocNode[] }

async function loadToc(zip: ZipReader, opf: Document, items: ManifestItem[]): Promise<TocEntry[]> {
  const tocId = attr(first(all(opf, 'spine')), 'toc')
  const candidates = [
    items.find((item) => item.properties.includes('nav')),
    items.find((item) => item.id === tocId),
    items.find((item) => item.mediaType === 'application/x-dtbncx+xml'),
    items.find((item) => /\.ncx$/i.test(item.path)),
  ]
  for (const item of candidates) {
    const name = item ? zip.find(item.path) : null
    if (!item || !name) {
      continue
    }
    const doc = await loadDoc(zip, name)
    const nodes = item.properties.includes('nav') ? parseNav(doc) : parseNcx(doc)
    if (nodes.length > 0) {
      return flattenToc(nodes, dirOf(item.path))
    }
  }
  return []
}

/** EPUB 3 的目录是书里一个普通的 XHTML 页面：nav > ol > li，li 里可以再嵌 ol */
function parseNav(doc: Document): TocNode[] {
  const navs = Array.from(doc.querySelectorAll('nav'))
  const toc =
    navs.find((nav) => (attr(nav, 'epub:type') ?? '').split(/\s+/).includes('toc')) ?? first(navs)
  if (!toc) {
    return []
  }

  const roots: TocNode[] = []
  const nodes = new Map<Element, TocNode>()
  for (const li of Array.from(toc.getElementsByTagName('li'))) {
    // li 自己的链接：再往里一层 ol 里的链接属于它的子项
    const own = Array.from(li.getElementsByTagName('a')).find(
      (link) => nearestAncestor(link, 'li') === li,
    )
    const node: TocNode = { label: '', href: null, children: [] }
    nodes.set(li, node)
    if (own) {
      node.href = attr(own, 'href')
      node.label = cleanLabel(own.textContent ?? '')
    } else {
      node.label = ownText(li)
    }
    const parent = nearestAncestor(li, 'li')
    if (parent) {
      nodes.get(parent)?.children.push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

/** li 自己的文字，不含嵌套 ol 里的子项 */
function ownText(li: Element): string {
  let text = ''
  const walker = li.ownerDocument.createTreeWalker(li, SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const list = nearestAncestor(node.parentElement, 'ol')
    if (!list || list === li.parentElement) {
      text += node.nodeValue ?? ''
    }
  }
  return cleanLabel(text)
}

/** EPUB 2 的目录是 NCX 文件：navMap > navPoint，navPoint 里再嵌 navPoint */
function parseNcx(doc: Document): TocNode[] {
  // 页码表（navList）里也是 navPoint，只认 navMap 里的
  const navMap = first(all(doc, 'navmap')) ?? doc
  const roots: TocNode[] = []
  const nodes = new Map<Element, TocNode>()
  for (const point of all(navMap, 'navpoint')) {
    const label = all(point, 'navlabel').find((el) => nearestAncestor(el, 'navpoint') === point)
    const content = all(point, 'content').find((el) => nearestAncestor(el, 'navpoint') === point)
    const node: TocNode = {
      label: cleanLabel(label?.textContent ?? ''),
      href: attr(content, 'src'),
      children: [],
    }
    nodes.set(point, node)
    const parent = nearestAncestor(point, 'navpoint')
    if (parent) {
      nodes.get(parent)?.children.push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

/** 没有名字的目录项：带着下级的并进上一层，只是一个页面的去掉（当目录没列到它） */
function pruneToc(list: TocNode[]): TocNode[] {
  return list.flatMap((node) =>
    cleanLabel(node.label)
      ? [{ ...node, children: pruneToc(node.children) }]
      : pruneToc(node.children),
  )
}

function flattenToc(nodes: TocNode[], baseDir: string): TocEntry[] {
  // 顶层只有一个分组时，它是「目录」「正文」这类包装，往下找真正的层级
  let top = pruneToc(nodes)
  while (top.length === 1 && top[0]?.children.length) {
    top = top[0].children
  }

  const entries: TocEntry[] = []
  const walk = (list: TocNode[], depth: number, section: string | null, ancestry: string) => {
    for (const node of list) {
      const target = node.href ? splitHref(baseDir, node.href) : null
      entries.push({
        label: node.label,
        path: target?.path ?? null,
        fragment: target?.fragment ?? null,
        depth,
        section,
        ancestry,
        disambiguate: false,
        leaf: node.children.length === 0,
        anchorText: null,
      })
      walk(
        node.children,
        depth + 1,
        depth === 0 ? node.label : section,
        // 中间层的分组名记下来备用
        depth >= 1 ? joinLabel(ancestry, node.label) : '',
      )
    }
  }
  walk(top, 0, null, '')
  for (const entry of entries) {
    entry.label = tidyLabel(entry.label)
  }
  const seen = new Map<string, number>()
  for (const entry of entries) {
    const key = `${entry.section ?? ''}\u0000${normalize(entry.label)}`
    entry.disambiguate = false
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }
  for (const entry of entries) {
    const key = `${entry.section ?? ''}\u0000${normalize(entry.label)}`
    entry.disambiguate = (seen.get(key) ?? 0) > 1
  }
  // 扁平的目录把章里的小节也一级列了出来（第1章 …、一、二、第2章 …、一、二）：
  // 小节名接在它前面那一章的名字后面
  let lead = ''
  for (const entry of entries) {
    if (entry.depth !== 0 || !entry.leaf) {
      continue
    }
    if (!isWeakLabel(entry.label)) {
      lead = NUMBERED_CHAPTER.test(normalize(entry.label)) ? entry.label : ''
    } else if (lead) {
      entry.ancestry = lead
      entry.disambiguate = true
    }
  }
  return entries
}

/** 章节名一般就用目录名；同一卷里重名的（四幕里的四个「第一场」）才把上级的名字带在前面 */
function entryLabel(entry: TocEntry): string {
  return entry.disambiguate ? joinLabel(entry.ancestry, entry.label) : entry.label
}

/** 上级的名字连在前面；自己的名字已经带着它时不重复 */
function joinLabel(parent: string, label: string): string {
  if (!parent || !label) {
    return parent || label
  }
  return normalize(label).startsWith(normalize(parent)) ? label : `${parent} ${label}`
}

function splitHref(baseDir: string, href: string): { path: string; fragment: string | null } {
  const hash = href.indexOf('#')
  return {
    path: resolvePath(baseDir, hash < 0 ? href : href.slice(0, hash)),
    fragment: hash < 0 || hash === href.length - 1 ? null : decodePart(href.slice(hash + 1)),
  }
}

/** 目录项该归哪一卷；null 表示未分卷 */
function volumeNameOf(entry: TocEntry, volumeCount: number): string | null {
  if (entry.depth > 0) {
    return volumeName(entry.section)
  }
  if (!entry.leaf) {
    // 顶层分组自己带的页面（卷首）算这一卷的第一章
    return volumeName(entry.label)
  }
  // 顶层章节出现在分卷之后时单独成卷：未分卷排在所有分卷之前，放进去会打乱顺序
  return volumeCount > 0 ? volumeName(entry.label) : null
}

function volumeName(label: string | null): string {
  const name = cleanLabel(label ?? '')
  return clip(name || '未命名分卷', MAX_VOLUME_NAME_CHARS)
}

/* ---------- 正文抽取 ---------- */

/**
 * 按文档顺序收集文字，切成若干段。块级元素前后断行；标题元素里的文字带上标记，
 * 用来认章节标题；进入 `anchors` 里的元素就切换当前段，一个文件排了多章时靠它切章。
 */
type ImageResolver = (element: Element) => string | null

class Segments {
  private readonly buckets: RawLine[][]
  private readonly anchors: Map<Element, number>
  private readonly onImage: ImageResolver | undefined
  /** 当前写到哪一段 */
  private active: number
  private firstHit = -1
  private parts: string[] = []
  private onlyHeading = true

  constructor(count: number, anchors: Map<Element, number>, onImage?: ImageResolver) {
    this.anchors = anchors
    this.onImage = onImage
    // 多出来的一格存第一个锚点之前的内容
    this.buckets = Array.from({ length: count + 1 }, () => [])
    this.active = count
  }

  run(root: Node): RawLine[][] {
    this.visit(root, false)
    this.breakLine()
    // 锚点之前的内容并进最先命中的那一段
    const preamble = this.buckets[this.buckets.length - 1] ?? []
    if (preamble.length > 0 && this.buckets.length > 1) {
      const target = this.firstHit >= 0 ? this.firstHit : 0
      this.buckets[target] = [...preamble, ...(this.buckets[target] ?? [])]
    }
    return this.buckets.slice(0, -1).map(mergeCodeLines)
  }

  private visit(node: Node, heading: boolean) {
    if (node.nodeType === TEXT_NODE) {
      if (node.nodeValue) {
        this.push(node.nodeValue, heading)
      }
      return
    }
    if (node.nodeType !== ELEMENT_NODE) {
      return
    }
    const element = node as Element
    const tag = element.localName.toLowerCase()
    const anchor = this.anchors.get(element)
    if (anchor !== undefined) {
      this.breakLine()
      this.active = anchor
      if (this.firstHit < 0) {
        this.firstHit = anchor
      }
    }
    if (tag === 'br') {
      this.breakLine()
      return
    }
    if (tag === 'img') {
      this.emitImage(element)
      return
    }
    if (tag === 'svg') {
      // 许多 EPUB 用 <svg><image href="..."/></svg> 包裹整页插图
      for (const image of all(element, 'image')) {
        this.emitImage(image)
      }
      return
    }
    if (SKIP_TAGS.has(tag) || isNote(element)) {
      return
    }
    if (isPreBlock(element)) {
      if (!isLineNumberGutter(element)) {
        const rawCode = extractCodeText(element)
        const fenced = formatCodeFence(rawCode, detectCodeLanguage(element))
        if (fenced) {
          this.breakLine()
          this.buckets[this.active]?.push({ text: fenced, heading: false, code: true })
        }
      }
      return
    }
    if (isCodeContainerElement(element)) {
      const rawCode = extractCodeText(element)
      const fenced = formatCodeFence(rawCode, detectCodeLanguage(element))
      if (fenced) {
        this.breakLine()
        this.buckets[this.active]?.push({ text: fenced, heading: false, code: true })
      }
      return
    }
    if (isCodeLineElement(element)) {
      const rawCode = extractCodeText(element)
      this.breakLine()
      this.buckets[this.active]?.push({
        text: rawCode,
        heading: false,
        codeLine: true,
        codeLang: detectCodeLanguage(element),
      })
      return
    }
    const block = BLOCK_TAGS.has(tag)
    if (block) {
      this.breakLine()
    }
    for (let child = element.firstChild; child; child = child.nextSibling) {
      this.visit(child, heading || HEADING_TAGS.has(tag))
    }
    if (block) {
      this.breakLine()
    }
  }

  private push(text: string, heading: boolean) {
    this.parts.push(text)
    this.onlyHeading &&= heading
  }

  private emitImage(element: Element) {
    if (!this.onImage) {
      return
    }
    const markdown = this.onImage(element)
    if (!markdown) {
      return
    }
    this.breakLine()
    this.buckets[this.active]?.push({ text: markdown, heading: false, image: true })
  }

  private breakLine() {
    const text = this.parts.join('')
    if (text.trim()) {
      this.buckets[this.active]?.push({ text, heading: this.onlyHeading })
    }
    this.parts = []
    this.onlyHeading = true
  }
}

/** 行内脚注夹在句子中间，抽出来只会把正文截断；块级的脚注留着，会单独成段 */
function isNote(element: Element): boolean {
  const type = attr(element, 'epub:type')
  return type !== null && /\b(footnote|endnote|rearnote)\b/.test(type)
}

const CODE_CONTAINER_TAGS = new Set(['div', 'blockquote', 'figure', 'section'])
const CODE_BLOCK_CLASS_RE =
  /(?:^|\s)(?:code|codeblock|code-?block|code-?box|code-?listing|code-?snippet|code-?sample|programlisting|sourcecode|source-?code|listing|preformatted|hljs|highlight|prism|daima)(?:\s|$)/i
const CODE_LINE_CLASS_RE =
  /(?:^|\s)(?:code|code[-_]?line|code[-_]?para|code[-_]?text|codeblock|code-?block|programlisting|sourcecode|source-?code|listing|daima)(?:\s|$)/i
const LINE_NUMBER_CLASS_RE = /\b(?:linenos?|line-?num(?:ber)?s?|gutter)\b/i
const INLINE_CODE_TAGS = new Set(['code', 'kbd', 'samp', 'tt'])
const CODE_LINE_WRAPPER_TAGS = new Set(['div', 'p', 'li', 'tr'])

function hasPreDescendant(element: Element): boolean {
  return all(element, 'pre').length > 0
}

function hasMediaOrHeadingDescendant(element: Element): boolean {
  return (
    all(element, 'img').length > 0 ||
    all(element, 'svg').length > 0 ||
    Array.from(element.getElementsByTagName('*')).some((el) => HEADING_TAGS.has(nameOf(el)))
  )
}

function isPreBlock(element: Element): boolean {
  const tag = nameOf(element)
  if (tag === 'pre') {
    return true
  }
  const style = attr(element, 'style') ?? ''
  if (
    /white-space\s*:\s*pre(?:-wrap|-line)?\b/i.test(style) &&
    !hasPreDescendant(element) &&
    !hasMediaOrHeadingDescendant(element)
  ) {
    return true
  }
  return false
}

function isCodeContainerElement(element: Element): boolean {
  const tag = nameOf(element)
  if (!CODE_CONTAINER_TAGS.has(tag)) {
    return false
  }
  const className = attr(element, 'class') ?? ''
  if (!CODE_BLOCK_CLASS_RE.test(className)) {
    return false
  }
  if (hasPreDescendant(element) || hasMediaOrHeadingDescendant(element)) {
    return false
  }
  return true
}

function isCodeLineElement(element: Element): boolean {
  const tag = nameOf(element)
  if (tag !== 'p') {
    return false
  }
  if (hasPreDescendant(element) || hasMediaOrHeadingDescendant(element)) {
    return false
  }
  const className = attr(element, 'class') ?? ''
  if (CODE_LINE_CLASS_RE.test(className)) {
    return true
  }
  // 整段只有 <code>/<tt> 元素（不含段落说明文字）视为代码行
  let hasCodeChild = false
  for (let child = element.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === TEXT_NODE) {
      if ((child.nodeValue ?? '').replace(/[\s\u00a0\u200b-\u200d\ufeff]/g, '') !== '') {
        return false
      }
      continue
    }
    if (child.nodeType === ELEMENT_NODE) {
      const childTag = nameOf(child as Element)
      if (INLINE_CODE_TAGS.has(childTag)) {
        hasCodeChild = true
      } else if (childTag !== 'br') {
        return false
      }
    }
  }
  return hasCodeChild
}

/** 跳过 Pygments / Pandoc / Sphinx 生成的纯行号列 <pre> */
function isLineNumberGutter(element: Element): boolean {
  const selfClass = attr(element, 'class') ?? ''
  if (LINE_NUMBER_CLASS_RE.test(selfClass)) {
    return true
  }
  const td = nearestAncestor(element, 'td')
  if (!td) {
    return false
  }
  if (LINE_NUMBER_CLASS_RE.test(attr(td, 'class') ?? '')) {
    return true
  }
  const tr = nearestAncestor(td, 'tr')
  if (!tr || all(tr, 'pre').length < 2) {
    return false
  }
  const lines = extractCodeText(element)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return lines.length >= 2 && lines.every((line) => /^\d+$/.test(line))
}

function extractCodeText(root: Element): string {
  const parts: string[] = []
  const appendNewline = () => {
    const last = parts[parts.length - 1]
    if (last !== undefined && !last.endsWith('\n')) {
      parts.push('\n')
    }
  }
  const hasLineWrapperChild = (el: Element | null): boolean => {
    if (!el) {
      return false
    }
    for (let child = el.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === ELEMENT_NODE && CODE_LINE_WRAPPER_TAGS.has(nameOf(child as Element))) {
        return true
      }
    }
    return false
  }
  const walk = (node: Node) => {
    if (node.nodeType === TEXT_NODE) {
      const value = node.nodeValue ?? ''
      if (!value) {
        return
      }
      // <div>/<p> 逐行包裹代码时，忽略标签之间的 HTML 排版空白，避免每行中间多出空行
      if (/^[\r\n \t]+$/.test(value) && hasLineWrapperChild(node.parentElement)) {
        return
      }
      parts.push(value)
      return
    }
    if (node.nodeType !== ELEMENT_NODE) {
      return
    }
    const element = node as Element
    const tag = nameOf(element)
    if (tag === 'br') {
      parts.push('\n')
      return
    }
    if (SKIP_TAGS.has(tag) || isNote(element)) {
      return
    }
    // 跳过代码块里的行号 span（如 <span class="lineno">1</span>）
    const className = attr(element, 'class') ?? ''
    if (tag === 'span' && LINE_NUMBER_CLASS_RE.test(className)) {
      return
    }
    const isLineWrapper = element !== root && CODE_LINE_WRAPPER_TAGS.has(tag)
    if (isLineWrapper && parts.length > 0) {
      appendNewline()
    }
    for (let child = element.firstChild; child; child = child.nextSibling) {
      walk(child)
    }
    if (isLineWrapper) {
      appendNewline()
    }
  }
  walk(root)
  return parts.join('')
}

function detectCodeLanguage(element: Element): string {
  const candidates: Element[] = [element]
  const innerCode = first(all(element, 'code'))
  if (innerCode) {
    candidates.push(innerCode)
  }
  if (element.parentElement) {
    candidates.push(element.parentElement)
  }
  for (const el of candidates) {
    const dataLang =
      attr(el, 'data-code-language') ?? attr(el, 'data-language') ?? attr(el, 'data-lang')
    if (dataLang) {
      const cleaned = sanitizeCodeLanguage(dataLang)
      if (cleaned) {
        return cleaned
      }
    }
    const className = attr(el, 'class') ?? ''
    const patterns = [
      /\blanguage-([a-z0-9_+#.-]+)\b/i,
      /\blang-([a-z0-9_+#.-]+)\b/i,
      /\bbrush:\s*([a-z0-9_+#.-]+)/i,
      /\bsourceCode\s+([a-z0-9_+#.-]+)\b/i,
      /\bhighlight-([a-z0-9_+#.-]+)\b/i,
    ]
    for (const pattern of patterns) {
      const match = pattern.exec(className)
      if (match?.[1]) {
        const cleaned = sanitizeCodeLanguage(match[1])
        if (cleaned && cleaned !== 'none' && cleaned !== 'plain' && cleaned !== 'text') {
          return cleaned
        }
      }
    }
  }
  return ''
}

function mergeCodeLines(lines: RawLine[]): RawLine[] {
  const result: RawLine[] = []
  let pending: string[] = []
  let pendingLang = ''

  const flush = () => {
    if (pending.length === 0) {
      return
    }
    const fenced = formatCodeFence(pending.join('\n'), pendingLang)
    if (fenced) {
      result.push({ text: fenced, heading: false, code: true })
    }
    pending = []
    pendingLang = ''
  }

  for (const line of lines) {
    if (line.codeLine) {
      pending.push(line.text)
      if (!pendingLang && line.codeLang) {
        pendingLang = line.codeLang
      }
    } else {
      flush()
      result.push(line)
    }
  }
  flush()
  return result
}

function extract(root: Node, anchors: Map<Element, number>, onImage?: ImageResolver): RawLine[][] {
  return new Segments(Math.max(anchors.size, 1), anchors, onImage).run(root)
}

/** 一个文件只算一章时，整个文件就是一段 */
function extractWhole(root: Node, onImage?: ImageResolver): RawLine[] {
  return extract(root, new Map(), onImage)[0] ?? []
}

/**
 * 目录里指向这个文件的条目 → 各自的锚点。带片段的找对应元素，不带的从文件开头算；
 * 找不到的条目丢掉。没有任何条目能定位时返回空数组。
 */
function planSegments(doc: Document, root: Element, entries: TocEntry[]) {
  const plans: { entry: TocEntry; anchor: Element | null }[] = []
  const missing: TocEntry[] = []
  const taken = new Map<Element, number>()
  for (const entry of entries) {
    const anchor =
      (entry.anchorText === null ? null : findHeading(root, entry.anchorText)) ??
      (entry.fragment === null ? root : findAnchor(doc, root, entry.fragment))
    if (!anchor) {
      // 目录里的锚点在正文里找不到（转换工具改过 id）：一个文件就是一章的，从文件开头算
      if (!taken.has(root)) {
        taken.set(root, plans.length)
        plans.push({ entry, anchor: root })
      } else {
        missing.push(entry)
      }
      continue
    }
    const earlier = taken.get(anchor)
    if (earlier !== undefined) {
      // 分卷、分组的目录项常常就指向它第一个小节的位置：小节用自己的锚点，分组另找
      if (plans[earlier]?.entry.leaf) {
        missing.push(entry)
        continue
      }
      missing.push(plans[earlier].entry)
      plans[earlier] = { entry, anchor }
      continue
    }
    taken.set(anchor, plans.length)
    plans.push({ entry, anchor })
  }
  return { plans, missing }
}

function findHeading(root: Element, text: string): Element | null {
  for (const heading of Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
    if (normalize(cleanLine(heading.textContent ?? '')) === text) {
      return heading
    }
  }
  return null
}

/** 目录名是不是出现在这一段的开头（前三行里）；不在的话这个目录项多半指错了地方 */
function startsWithLabel(lines: RawLine[], label: string) {
  const wanted = normalize(label)
  return (
    wanted !== '' && lines.slice(0, 3).some((line) => labelKey(cleanLine(line.text)) === wanted)
  )
}

function findAnchor(doc: Document, root: Element, fragment: string): Element | null {
  const id = decodePart(fragment)
  // Kindle 转出来的书把锚点标在 body 上
  if ((attr(root, 'id') ?? '').toLowerCase() === id.toLowerCase()) {
    return root
  }
  const named = Array.from(doc.querySelectorAll('a[name]')).find((a) => attr(a, 'name') === id)
  if (named && root.contains(named)) {
    return named
  }
  const withId = Array.from(root.querySelectorAll('[id]'))
  return (
    withId.find((element) => attr(element, 'id') === id) ??
    withId.find((element) => (attr(element, 'id') ?? '').toLowerCase() === id.toLowerCase()) ??
    null
  )
}

/** 没有目录项的页面如果整页都是链接，多半是目录页，抽出来只会是一串章节名 */
function looksLikeTocPage(doc: Document, labels: Set<string>): boolean {
  // 目录页：大半的行都是目录里有的名字（纸书目录排过来的还带一串引导点和页码）
  const lines = extractWhole(doc.documentElement)
    .map((line) => cleanLine(line.text))
    .filter(Boolean)
  const listed = lines.filter(
    (line) => labels.has(labelKey(line)) || labels.has(labelKey(tocLineLabel(line))),
  ).length
  if (listed >= 3 && listed >= lines.length * 0.6) {
    return true
  }
  const links = Array.from(doc.querySelectorAll('a[href]'))
  if (links.length < 8) {
    return false
  }
  const linked = links.reduce((sum, link) => sum + compactLength(link.textContent), 0)
  return linked >= compactLength(doc.documentElement?.textContent) * 0.8
}

function compactLength(text: string | null | undefined): number {
  return text ? text.replace(SPACES, '').length : 0
}

/**
 * 目录没列到的文件是不是上一章的后半截：开头没有标题元素，或者开头的标题就是上一章的名字
 * （一章拆成几个文件时每段都重复一遍），或者文件名就是拆分出来的（part0009_split_001）
 */
function isContinuation(lines: RawLine[], previous: SplitChapter, name: string): boolean {
  if (/_split_\d+/i.test(baseName(name))) {
    return true
  }
  const top = lines.filter((line) => line.text.trim()).slice(0, HEADING_SCAN_LINES)
  const heading = top.find((line) => line.heading)
  return !heading || sameTitle(cleanLine(heading.text), previous.title)
}

/**
 * 一段原始文字 → 章节。标题的取舍：
 * - 有目录名用目录名；正文开头的标题元素比它更完整（「第一章 雨夜」对「第一章」）就用标题元素；
 * - 目录名只是序号之类的代号时，正文标题更有意义；
 * - 和标题重复的第一行去掉，免得阅读时标题出现两遍。
 * 没有正文的（封面页、空白页）返回 null。
 */
type PlannedChapter = { lines: RawLine[]; chapter: SplitChapter | null }

/**
 * 有的目录在各卷之后又把前几章按序号单列一遍：同一个文件里的「七」就是「七 星期六…」的前半段，
 * 并进那一章，不重复
 */
function mergeShadowChapters(
  items: PlannedChapter[],
  plans: { entry: TocEntry; anchor: Element | null }[],
): PlannedChapter[] {
  const merged = items.slice()
  plans.forEach((plan, index) => {
    const { entry } = plan
    const key = normalize(entry.label)
    const shadow = merged[index]?.chapter
    if (!shadow || entry.depth > 0 || !entry.leaf || !key || !isWeakLabel(entry.label)) {
      return
    }
    const target = plans.findIndex(
      (other, otherIndex) =>
        otherIndex !== index &&
        merged[otherIndex]?.chapter &&
        other.entry.depth > 0 &&
        normalize(other.entry.label).startsWith(key),
    )
    const item = target >= 0 ? merged[target] : undefined
    const chapter = item?.chapter
    if (!item || !chapter) {
      return
    }
    const from = plan.anchor
    const to = plans[target]?.anchor
    const following =
      from && to ? Boolean(from.compareDocumentPosition(to) & DOCUMENT_POSITION_FOLLOWING) : false
    merged[target] = {
      lines: item.lines,
      chapter: makeChapter(
        chapter.title,
        following
          ? [shadow.content, chapter.content].join('\n')
          : [chapter.content, shadow.content].join('\n'),
      ),
    }
    merged[index] = { lines: merged[index]?.lines ?? [], chapter: null }
  })
  return merged
}

function buildChapter(raw: RawLine[], entry: TocEntry | null, stem: string): SplitChapter | null {
  const lines = raw
    .map((line) => ({
      text: line.image || line.code ? line.text : cleanLine(line.text),
      heading: line.image || line.code ? false : line.heading,
      image: Boolean(line.image),
      code: Boolean(line.code),
    }))
    .filter((line) => line.text)
  if (lines.length === 0) {
    return entry ? makeChapter(cleanLabel(entryLabel(entry)), '') : null
  }

  const label = cleanLabel(entry ? entryLabel(entry) : '')
  // 转换工具把正文第一句包进了标题元素：带句号的不是章名
  const isHeading = (line: { text: string; heading: boolean; image: boolean; code: boolean }) =>
    !line.image &&
    !line.code &&
    line.heading &&
    line.text.length <= MAX_HEADING_CHARS &&
    !/[。！？]/.test(line.text)
  // 开头两行里的标题元素；目录名对应的那一个排在卷名后面时以它为准
  const headingIndex = lines.findIndex(
    (line, index) => index < HEADING_SCAN_LINES && isHeading(line),
  )
  const matchingIndex = lines.findIndex(
    (line, index) => index < HEADING_SCAN_LINES && isHeading(line) && sameTitle(line.text, label),
  )
  const index = matchingIndex >= 0 ? matchingIndex : headingIndex
  const heading = index >= 0 ? (lines[index]?.text ?? '') : ''

  const weak = !label || isWeakLabel(label)
  let title = label
  let dropFrom = -1
  if (heading) {
    // 标题元素是目录名的完整形式，或者目录名只是个序号
    if (weak || normalize(heading).startsWith(normalize(label))) {
      title = heading
    } else if (isNumberOnly(label)) {
      // 「第1章」加上标题元素里的章名：第1章 眉娘浪语
      title = joinLabel(label, heading)
      dropFrom = lines.slice(0, index).every((line) => line.heading) ? 0 : index
    }
    if (weak || matchingIndex >= 0 || normalize(label).endsWith(normalize(heading))) {
      // 标题行前面的其它标题行是卷名、章名，一起去掉
      dropFrom = lines.slice(0, index).every((line) => line.heading) ? 0 : index
    }
  } else if (
    weak &&
    lines.length > 1 &&
    !lines[0]?.image &&
    !lines[0]?.code &&
    looksLikeChapterTitle(lines[0]?.text ?? '')
  ) {
    // 目录名只是序号、正文第一行是「第一部分」这样的章名
    title = lines[0]?.text ?? ''
    dropFrom = 0
  } else if (
    label &&
    !lines[0]?.image &&
    !lines[0]?.code &&
    (lines[0]?.text.length ?? Infinity) <= 40 &&
    normalize(label).endsWith(normalize(lines[0]?.text ?? ''))
  ) {
    // 没有标题元素时，正文第一行如果正好就是目录名（或目录名去掉「第一章」），也当作标题行去掉
    dropFrom = 0
  }
  if (!title) {
    title = guessFrontMatterName(lines)
    const lead = !label && !heading ? leadingTitle(lines) : ''
    if (lead) {
      title = lead
      dropFrom = 0
    }
  }

  const body = dropFrom >= 0 ? lines.slice(dropFrom + 1) : lines
  if (body.length === 0) {
    return entry ? makeChapter(title || stem, '') : null
  }
  return makeChapter(title || stem, body.map((line) => line.text).join('\n'))
}

/** 一眼是章节名的第一行：「第一章 雨夜」「序章」「Chapter 3」 */
const TITLE_LINE =
  /^(?:第[零〇一二三四五六七八九十百千万两0-9]+[章回节卷部集幕场话]|序章|序幕|楔子|引子|前言|自序|后记|尾声|终章|附录|chapter\s+\d+|part\s+\d+)/i

/** 注释页的目录名：里面的标题和章名一模一样 */
const NOTES_LABEL = /^(?:注释|注释与引用|注解|参考文献|尾注|译名对照|notes?)$/i

/** 目录名开头的「第X章」「第三章」 */
const CHAPTER_PREFIX =
  /^(?:第[零〇一二三四五六七八九十百千万两0-9]+[章回节卷部集幕场话篇]|chapter\s+\d+|part\s+\d+)/i

/** 「第3章 眉娘浪语」这类带序号的章名 */
const NUMBERED_CHAPTER =
  /^(?:第[零〇一二三四五六七八九十百千万两0-9]+[章回卷部]|chapter\s+\d+|part\s+\d+)/i

/**
 * 没有标题元素也没有目录名时，正文第一行像标题就用它：一眼是章节名的，
 * 或者只有几个字、不带任何标点的一短行（后面还有别的段落）
 */
function leadingTitle(
  lines: { text: string; heading: boolean; image?: boolean; code?: boolean }[],
): string {
  if (lines[0]?.image || lines[0]?.code) {
    return ''
  }
  const text = lines[0]?.text ?? ''
  if (!text || text.length > MAX_HEADING_CHARS) {
    return ''
  }
  if (looksLikeChapterTitle(text)) {
    return text
  }
  return lines.length >= 3 && text.length <= 12 && !/\p{P}|\p{S}/u.test(text) ? text : ''
}

/** 「第一部分」「第三章」这样的一行才是章名；「第一部影片大约十分钟便结束了。」只是正文的第一句 */
function looksLikeChapterTitle(text: string): boolean {
  return text.length <= 40 && TITLE_LINE.test(text) && !/[。，！？；：”、]/.test(text)
}

/** 目录名只是序号时，接上来的正文开头的「第一部分」才是章名 */
function chapterLead(chapter: SplitChapter): { title: string; content: string } | null {
  const parts = chapter.content.split('\n')
  const first = parts[0] ?? ''
  return parts.length > 1 && looksLikeChapterTitle(first)
    ? { title: first, content: parts.slice(1).join('\n') }
    : null
}

/**
 * 出版社做目录时把正文的第一句当成了章名（「第一部影片大约十分钟便结束了。」）：
 * 只留开头的「第一部」
 */
function tidyLabel(label: string): string {
  const match = CHAPTER_PREFIX.exec(label)
  if (!match) {
    return label
  }
  const rest = label.slice(match[0].length)
  return rest.length > 30 || /[。！？]/.test(rest) ? match[0] : label
}

/** 比对目录名用：去掉空白和标点，章名后面跟的注释序号（「后记[1]」的 1）也不算 */
/** 正文开始前只有几行、第一行就是书名的页面是扉页 */
function isTitlePage(lines: RawLine[], bookTitle: string): boolean {
  if (lines.some((line) => line.image || line.code)) {
    return false
  }
  const firstLine = normalize(cleanLine(lines[0]?.text ?? ''))
  if (!bookTitle || !firstLine || lines.length > 6) {
    return false
  }
  return (
    lines.reduce((sum, line) => sum + cleanLine(line.text).length, 0) <= 60 &&
    (bookTitle.startsWith(firstLine) || firstLine.startsWith(bookTitle))
  )
}

/** 目录行「标题······12」只留标题 */
function tocLineLabel(text: string): string {
  return TOC_LINE.exec(text)?.[1] ?? text
}

/** 比对目录名用：去掉空白标点；章名后面跟的注释序号（「后记[1]」）也不算 */
function labelKey(text: string): string {
  return normalize(text).replace(/(?<=\D)\d+$/, '')
}

/**
 * 正文文件开头照抄的一遍目录（「目录」「第一部」「第二部」…）不是正文，去掉。
 * 至少连着对上三个目录名才动手，免得误伤正好和章节同名的话
 */
function stripTocEcho(lines: RawLine[], labels: Set<string>): RawLine[] {
  let index = 0
  let matched = 0
  while (index < lines.length) {
    if (lines[index]?.image || lines[index]?.code) {
      break
    }
    const text = tocLineLabel(cleanLine(lines[index]?.text ?? ''))
    if (labels.has(labelKey(text))) {
      matched++
    } else if (!(matched === 0 && /^(?:目录|contents|table\s+of\s+contents)$/i.test(text))) {
      break
    }
    index++
  }
  return matched >= 3 ? lines.slice(index) : lines
}

function guessFrontMatterName(lines: { text: string; image?: boolean; code?: boolean }[]): string {
  const text = lines
    .filter((line) => !line.image && !line.code)
    .slice(0, 3)
    .map((line) => line.text)
    .join('\n')
    .slice(0, 300)
  return FRONT_MATTER_NAMES.find(([pattern]) => pattern.test(text))?.[1] ?? ''
}

/** 超过单章上限的章节原样导不进来，按段落切成几段，一个字都不丢 */
function splitOversized(chapter: SplitChapter, warnings: string[]): SplitChapter[] {
  if (!chapter.oversized) {
    return [chapter]
  }
  warnings.push(`「${chapter.title}」超过单章 30 万字上限，已按字数切成多章。`)
  const pieces: string[][] = [[]]
  let length = 0
  let openFence: { char: '`' | '~'; length: number } | null = null
  for (const line of chapter.content.split('\n')) {
    if (!openFence && length >= FALLBACK_PIECE_CHARS) {
      pieces.push([])
      length = 0
    }
    if (openFence) {
      if (isCodeFenceClose(line, openFence.char, openFence.length)) {
        openFence = null
      }
    } else {
      const opened = parseCodeFenceOpen(line)
      if (opened) {
        openFence = { char: opened.char, length: opened.length }
      }
    }
    pieces[pieces.length - 1]?.push(line)
    length += line.length + 1
  }
  return pieces
    .filter((lines) => lines.length > 0)
    .map((lines, index) => makeChapter(`${chapter.title}（${index + 1}）`, lines.join('\n')))
}

function makeChapter(title: string, content: string): SplitChapter {
  const imageCount = countBookImages(content)
  return {
    title: clip(cleanLabel(title), MAX_TITLE_CHARS),
    content,
    wordCount: countWords(content),
    oversized: content.length + imageCount * IMAGE_URL_GROWTH > MAX_CHAPTER_CHARS,
  }
}

/** 「第十二章 雨夜」对「第12章」：序号统一成阿拉伯数字，再忽略空白和标点比较 */
function normalize(text: string): string {
  return text
    .replace(CHAPTER_NUMERAL, (_, numeral: string) => {
      const value = /^\d+$/.test(numeral) ? Number(numeral) : cnNum(numeral)
      return value === null ? numeral : String(value)
    })
    .replace(PUNCTUATION, '')
}

function sameTitle(a: string, b: string): boolean {
  const x = normalize(a)
  const y = normalize(b)
  if (x === y) {
    return true
  }
  const shorter = Math.min(x.length, y.length)
  return shorter >= 2 && (x.startsWith(y) || y.startsWith(x) || x.endsWith(y) || y.endsWith(x))
}

/** 「01」「十二」「一」这类只有序号的目录名，不如正文里的标题 */
type Placed = { chapter: SplitChapter; container: SplitChapter[]; listed: boolean }

/** 「一」「01」「1.2」这样的序号：说明不了章节内容 */
function isWeakLabel(label: string): boolean {
  const value = label.replace(PUNCTUATION, '')
  return /^\d+$/.test(value) || label.trim().length <= 2
}

/** 「第3章」「第三章」「Chapter 2」：是章名，但只有序号 */
function isNumberOnly(label: string): boolean {
  return NUMBER_ONLY_LABEL.test(label.trim())
}

const NUMBER_ONLY_LABEL =
  /^(?:第[零〇一二三四五六七八九十百千万两0-9]+[章回节卷部集幕场话篇]?|chapter\s+\d+|part\s+\d+|\d+(?:[.-]\d+)*)$/i

/** 正文里的一行：去掉看不见的字符，空白压成一个空格，中文标点旁边的空格去掉 */
function cleanLine(text: string): string {
  return text
    .replace(INVISIBLE_CHARS, '')
    .replace(SPACES, ' ')
    .replace(SPACE_BEFORE_PUNCTUATION, '')
    .replace(SPACE_AFTER_PUNCTUATION, '')
    .trim()
}

/** 目录里的名字是出版社排好的，只压空白 */
function cleanLabel(text: string): string {
  return text.replace(INVISIBLE_CHARS, '').replace(SPACES, ' ').trim()
}

function plainText(source: string): string {
  // EPUB 3 允许简介里写 HTML
  if (/[<&]/.test(source)) {
    const doc = new DOMParser().parseFromString(source, 'text/html')
    const root = first(all(doc, 'body')) ?? doc.documentElement
    return extractWhole(root)
      .map((line) => cleanLine(line.text))
      .filter(Boolean)
      .join('\n')
  }
  return source.split(/\n+/).map(cleanLine).filter(Boolean).join('\n')
}

/** 按字符（不是 UTF-16 代码单元）截断，不会切坏 emoji 和生僻字 */
function clip(text: string, max: number): string {
  const chars = Array.from(text)
  return chars.length > max ? chars.slice(0, max).join('') : text
}

/* ---------- 书的信息 ---------- */

function readAuthor(metadata: Element | Document): string {
  const creators = all(metadata, 'creator')
  const roles = creators.map((creator) => attr(creator, 'opf:role'))
  // 标了角色的只取作者，译者、编者不带进来
  const picked = roles.some((role) => role !== null)
    ? creators.filter((_, index) => roles[index] === 'aut')
    : creators
  const names = new Set(
    picked.map((creator) => cleanLine(creator.textContent ?? '')).filter(Boolean),
  )
  if (names.size > 0) {
    return Array.from(names).join('、')
  }
  const declared = all(metadata, 'meta').find((meta) => attr(meta, 'name') === 'author')
  return cleanLine(attr(declared, 'content') ?? '')
}

async function extractCover(
  zip: ZipReader,
  opf: Document,
  items: ManifestItem[],
): Promise<{ cover: Blob | null; note: string | null; entryPath: string | null }> {
  const metadata = first(all(opf, 'metadata'))
  const byId = new Map(items.map((item) => [item.id, item]))
  const images = items.filter((item) => item.mediaType.startsWith('image/'))
  const declared = metadata
    ? all(metadata, 'meta').find((meta) => attr(meta, 'name') === 'cover')
    : undefined
  const candidates = [
    items.find((item) => item.properties.includes('cover-image')),
    byId.get(attr(declared, 'content') ?? ''),
    items.find((item) => item.markedCover),
    images.find((item) => /cover/i.test(item.id)),
    images.find((item) => /cover/i.test(item.path)),
    images.length === 1 ? images[0] : undefined,
  ]

  for (const candidate of candidates) {
    const found = candidate ? await readCoverImage(zip, items, candidate) : null
    if (!found) {
      continue
    }
    if (!COVER_TYPES.has(found.type)) {
      return {
        cover: null,
        note: `EPUB 的封面是 ${found.type || '未知'} 格式，没有带入。`,
        entryPath: found.entryPath,
      }
    }
    if (found.bytes.byteLength > COVER_MAX_BYTES) {
      return {
        cover: null,
        note: 'EPUB 的封面超过 2MB，没有带入。',
        entryPath: found.entryPath,
      }
    }
    return {
      cover: new Blob([found.bytes], { type: found.type }),
      note: null,
      entryPath: found.entryPath,
    }
  }
  return { cover: null, note: null, entryPath: null }
}

/** 候选可能是封面图本身，也可能是一个只放了封面图的 XHTML 页面 */
async function readCoverImage(
  zip: ZipReader,
  items: ManifestItem[],
  item: ManifestItem,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string; entryPath: string } | null> {
  const name = zip.find(item.path)
  if (!name) {
    return null
  }
  let target = item
  if (!item.mediaType.startsWith('image/')) {
    const doc = await loadDoc(zip, name)
    const inner = [...all(doc, 'img'), ...all(doc, 'image')]
    const href = inner.map((element) => readImageHref(element)).find(Boolean)
    if (!href) {
      return null
    }
    const path = resolvePath(dirOf(item.path), href.split('#')[0] ?? '')
    target =
      items.find((candidate) => candidate.path.toLowerCase() === path.toLowerCase()) ??
      ({ id: '', path, mediaType: '', properties: [], markedCover: false } satisfies ManifestItem)
  }

  const imageName = zip.locate(target.path)
  if (!imageName) {
    return null
  }
  const bytes = await zip.bytes(imageName)
  // 小于这个大小的多半是占位图或图标
  if (bytes.byteLength < COVER_MIN_BYTES) {
    return null
  }
  return { bytes, type: target.mediaType || typeFromExtension(target.path), entryPath: imageName }
}

const GENERIC_IMAGE_ALT =
  /^(?:image|img|pic|picture|photo|figure|fig|cover|illustration|插图|图片|封面)?[\s_-]*\d*(?:\.(?:jpe?g|png|gif|webp|avif|svg|bmp))?$/i

function readImageHref(element: Element): string | null {
  return (
    (
      attr(element, 'src') ??
      element.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
      attr(element, 'xlink:href') ??
      attr(element, 'href')
    )?.trim() || null
  )
}

function cleanImageAlt(raw: string | null | undefined): string {
  const cleaned = sanitizeImageAlt(raw)
  if (!cleaned || GENERIC_IMAGE_ALT.test(cleaned)) {
    return ''
  }
  return cleaned
}

function decodeDataImage(uri: string): Uint8Array<ArrayBuffer> | null {
  const match = /^data:image\/[a-z0-9.+-]+;base64,([a-z0-9+/=\s]+)$/i.exec(uri)
  if (!match?.[1]) {
    return null
  }
  try {
    const binary = atob(match[1].replace(/\s+/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  } catch {
    return null
  }
}

function stripDroppedPlaceholders(content: string, droppedIds: Set<string>): string {
  const lines: string[] = []
  for (const rawLine of content.split('\n')) {
    const trimmed = rawLine.trim()
    const match = /^!\[[^\]\r\n]*\]\(epub-img:([a-z0-9-]+)\)$/.exec(trimmed)
    if (match?.[1] && droppedIds.has(match[1])) {
      continue
    }
    lines.push(rawLine)
  }
  return lines.join('\n').trim()
}

function typeFromExtension(path: string): string {
  switch (path.split('.').pop()?.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'png':
      return 'image/png'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    default:
      return ''
  }
}
