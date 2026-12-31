export const bookStatuses = ['serializing', 'completed', 'paused'] as const

export type BookStatus = (typeof bookStatuses)[number]

/** 在同一组里上移或下移一位 */
export type MoveDirection = 'up' | 'down'

export const bookStatusLabels: Record<BookStatus, string> = {
  serializing: '连载中',
  completed: '已完结',
  paused: '断更',
}

export type ChapterSummary = {
  id: string
  title: string
  wordCount: number
  volumeId: string | null
  /** 在全书阅读顺序里的序号，从 1 开始 */
  index: number
}

export type BookVolumeGroup = {
  id: string
  name: string
  chapters: ChapterSummary[]
}

export type BookSummaryProgress = {
  chapterId: string
  chapterTitle: string
  /** 0 - 1 之间的章内滚动比例 */
  scrollRatio: number
  /** 毫秒时间戳 */
  updatedAt: number
}

export type ReadingProgress = BookSummaryProgress & {
  /** 在全书阅读顺序里的序号，从 1 开始 */
  chapterIndex: number
  /** 当前视口对应的正文块索引，用于含插图章节的精准恢复 */
  blockIndex: number | null
}

export type BookSummary = {
  id: string
  name: string
  author: string | null
  cover: string | null
  status: BookStatus
  /** 毫秒时间戳 */
  updatedAt: number
  chapterCount: number
  wordCount: number
  readingProgress: BookSummaryProgress | null
}

export type BookDetail = {
  id: string
  name: string
  author: string | null
  cover: string | null
  intro: string | null
  status: BookStatus
  /** 毫秒时间戳 */
  createdAt: number
  /** 毫秒时间戳 */
  updatedAt: number
  chapterCount: number
  wordCount: number
  volumes: BookVolumeGroup[]
  /** 没有分卷的章节 */
  looseChapters: ChapterSummary[]
  readingProgress: ReadingProgress | null
}

export type ChapterContent = {
  bookId: string
  bookName: string
  chapter: {
    id: string
    title: string
    content: string
    wordCount: number
    volumeId: string | null
  }
  /** 在全书阅读顺序里的序号，从 1 开始 */
  index: number
  prevId: string | null
  nextId: string | null
}

/** 阅读顺序：未分卷的章节在前，其后按分卷顺序，组内按章节顺序。 */
export function readingOrder(
  detail: Pick<BookDetail, 'looseChapters' | 'volumes'>,
): ChapterSummary[] {
  return [...detail.looseChapters, ...detail.volumes.flatMap((volume) => volume.chapters)]
}

/** 阅读页和 MCP 都已加载目录，正文查询无需再次读取全书。 */
export function chapterContent(
  detail: BookDetail,
  chapter: ChapterContent['chapter'],
): ChapterContent | null {
  const order = readingOrder(detail)
  const index = order.findIndex((item) => item.id === chapter.id)
  if (index < 0) return null
  return {
    bookId: detail.id,
    bookName: detail.name,
    chapter,
    index: index + 1,
    prevId: order[index - 1]?.id ?? null,
    nextId: order[index + 1]?.id ?? null,
  }
}

export function formatWords(words: number) {
  return words.toLocaleString('zh-CN')
}

/** 阅读页挂在 /books/:id/read 下，但不带工作台外壳和书名页头。 */
export const READER_PATH_RE = /^\/books\/[^/]+\/read(?:\/|$)/

/** 已渲染的路由链里有没有阅读页。 */
export function isReaderRoute(matches: { pathname: string }[]): boolean {
  return matches.some((match) => READER_PATH_RE.test(match.pathname))
}
