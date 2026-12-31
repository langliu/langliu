import { and, asc, count, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'

import type { Database } from '~/lib/db.server'

import {
  book,
  bookChapter,
  bookCollectionBook,
  bookReadingProgress,
  bookReadingState,
  bookVolume,
} from '../../../db/schema/books'
import type {
  ChapterContent,
  ChapterSummary,
  MoveDirection,
  BookDetail,
  BookStatus,
  BookSummary,
  BookSummaryProgress,
  ReadingProgress,
} from './model'
import { countWords } from './word-count'

type BookInput = {
  name: string
  author?: string | undefined
  cover?: string | undefined
  intro?: string | undefined
  status: BookStatus
}

type VolumeInput = { id?: string | undefined; name: string }

type ChapterInput = {
  bookId: string
  id?: string | undefined
  volumeId: string | null
  title: string
  content: string
}

type Ordered = { id: string; sortOrder: number }

const nextOrder = (highest: number | null) => (highest ?? -1) + 1

/** 章节有增删改时更新图书的“最近更新”时间。 */
async function touch(db: Database, bookId: string, at: Date) {
  await db.update(book).set({ updatedAt: at }).where(eq(book.id, bookId))
}

/** 把 id 指的那一项与相邻的一项对调，即在同一组里上移或下移一位。 */
async function swapWithNeighbor(
  db: Database,
  rows: Ordered[],
  id: string,
  direction: MoveDirection,
  setOrder: (id: string, sortOrder: number) => BatchItem<'sqlite'>,
) {
  const index = rows.findIndex((row) => row.id === id)
  const target = direction === 'up' ? rows[index - 1] : rows[index + 1]
  if (index < 0 || !target) {
    return
  }
  await db.batch([setOrder(id, target.sortOrder), setOrder(target.id, rows[index].sortOrder)])
}

async function exists(query: Promise<{ id: string }[]>) {
  return Boolean((await query)[0])
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  return Math.min(1, Math.max(0, value))
}

// 工作台只需要最近阅读的两本书。进度时间相同时沿用书架的排序。
export async function recentReading(db: Database, ownerId: string) {
  const rows = await db
    .select({
      id: book.id,
      name: book.name,
      cover: book.cover,
      chapterId: bookChapter.id,
      chapterTitle: bookChapter.title,
      scrollRatio: bookReadingProgress.scrollRatio,
    })
    .from(bookReadingProgress)
    .innerJoin(book, eq(book.id, bookReadingProgress.bookId))
    .innerJoin(
      bookChapter,
      and(eq(bookChapter.id, bookReadingProgress.chapterId), eq(bookChapter.bookId, book.id)),
    )
    .where(eq(bookReadingProgress.userId, ownerId))
    .orderBy(desc(bookReadingProgress.updatedAt), desc(book.updatedAt), asc(book.name))
    .limit(2)
  return rows.map((row) => ({ ...row, scrollRatio: clampRatio(row.scrollRatio) }))
}

export async function listBooks(db: Database, ownerId?: string): Promise<BookSummary[]> {
  const [rows, progressRows] = await Promise.all([
    db
      .select({
        id: book.id,
        name: book.name,
        author: book.author,
        cover: book.cover,
        status: book.status,
        updatedAt: book.updatedAt,
        chapterCount: count(bookChapter.id),
        wordCount: sql<number>`coalesce(sum(${bookChapter.wordCount}), 0)`,
      })
      .from(book)
      .leftJoin(bookChapter, eq(bookChapter.bookId, book.id))
      .groupBy(book.id)
      .orderBy(desc(book.updatedAt), asc(book.name)),
    ownerId
      ? db
          .select({
            bookId: bookReadingProgress.bookId,
            chapterId: bookReadingProgress.chapterId,
            chapterTitle: bookChapter.title,
            scrollRatio: bookReadingProgress.scrollRatio,
            updatedAt: bookReadingProgress.updatedAt,
          })
          .from(bookReadingProgress)
          .innerJoin(
            bookChapter,
            and(
              eq(bookChapter.id, bookReadingProgress.chapterId),
              eq(bookChapter.bookId, bookReadingProgress.bookId),
            ),
          )
          .where(eq(bookReadingProgress.userId, ownerId))
      : Promise.resolve([]),
  ])

  const progressByBook = new Map<string, BookSummaryProgress>()
  for (const row of progressRows) {
    progressByBook.set(row.bookId, {
      chapterId: row.chapterId,
      chapterTitle: row.chapterTitle,
      scrollRatio: clampRatio(row.scrollRatio),
      updatedAt: row.updatedAt.getTime(),
    })
  }

  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.getTime(),
    wordCount: Number(row.wordCount),
    readingProgress: progressByBook.get(row.id) ?? null,
  }))
}

export async function getBook(
  db: Database,
  id: string,
  ownerId?: string,
): Promise<BookDetail | null> {
  const found = (await db.select().from(book).where(eq(book.id, id)))[0]
  if (!found) {
    return null
  }
  const [volumes, chapters, progressRows] = await Promise.all([
    db
      .select({ id: bookVolume.id, name: bookVolume.name })
      .from(bookVolume)
      .where(eq(bookVolume.bookId, id))
      .orderBy(asc(bookVolume.sortOrder), asc(bookVolume.name)),
    db
      .select({
        id: bookChapter.id,
        volumeId: bookChapter.volumeId,
        title: bookChapter.title,
        wordCount: bookChapter.wordCount,
      })
      .from(bookChapter)
      .where(eq(bookChapter.bookId, id))
      .orderBy(asc(bookChapter.sortOrder), asc(bookChapter.title)),
    ownerId
      ? db
          .select({
            chapterId: bookReadingProgress.chapterId,
            scrollRatio: bookReadingProgress.scrollRatio,
            blockIndex: bookReadingProgress.blockIndex,
            updatedAt: bookReadingProgress.updatedAt,
          })
          .from(bookReadingProgress)
          .where(and(eq(bookReadingProgress.userId, ownerId), eq(bookReadingProgress.bookId, id)))
      : Promise.resolve([]),
  ])

  const looseChapters: ChapterSummary[] = []
  const groups = volumes.map((volume) => ({ ...volume, chapters: new Array<ChapterSummary>() }))
  const byVolume = new Map<string | null, ChapterSummary[]>([[null, looseChapters]])
  for (const group of groups) byVolume.set(group.id, group.chapters)
  for (const chapter of chapters) {
    byVolume.get(chapter.volumeId)?.push({ ...chapter, index: 0 })
  }

  // Map 插入顺序就是阅读顺序：未分卷在前，随后按卷编号。
  const progressRow = progressRows[0]
  let matchedChapter: ChapterSummary | undefined
  let index = 0
  for (const group of byVolume.values()) {
    for (const chapter of group) {
      chapter.index = ++index
      if (chapter.id === progressRow?.chapterId) matchedChapter = chapter
    }
  }
  const readingProgress: ReadingProgress | null =
    progressRow && matchedChapter
      ? {
          chapterId: progressRow.chapterId,
          chapterTitle: matchedChapter.title,
          chapterIndex: matchedChapter.index,
          scrollRatio: clampRatio(progressRow.scrollRatio),
          blockIndex:
            typeof progressRow.blockIndex === 'number' && progressRow.blockIndex >= 0
              ? progressRow.blockIndex
              : null,
          updatedAt: progressRow.updatedAt.getTime(),
        }
      : null

  return {
    id: found.id,
    name: found.name,
    author: found.author,
    cover: found.cover,
    intro: found.intro,
    status: found.status,
    createdAt: found.createdAt.getTime(),
    updatedAt: found.updatedAt.getTime(),
    chapterCount: chapters.length,
    wordCount: chapters.reduce((total, chapter) => total + chapter.wordCount, 0),
    volumes: groups,
    looseChapters,
    readingProgress,
  }
}

export async function getReadingProgressChapterId(
  db: Database,
  ownerId: string,
  bookId: string,
): Promise<string | null> {
  const row = (
    await db
      .select({ chapterId: bookReadingProgress.chapterId })
      .from(bookReadingProgress)
      .innerJoin(
        bookChapter,
        and(
          eq(bookChapter.id, bookReadingProgress.chapterId),
          eq(bookChapter.bookId, bookReadingProgress.bookId),
        ),
      )
      .where(and(eq(bookReadingProgress.userId, ownerId), eq(bookReadingProgress.bookId, bookId)))
  )[0]
  return row?.chapterId ?? null
}

export async function saveReadingProgress(
  db: Database,
  ownerId: string,
  input: {
    bookId: string
    chapterId: string
    scrollRatio: number
    blockIndex?: number | null
  },
): Promise<boolean> {
  const ownsChapter = await exists(
    db
      .select({ id: bookChapter.id })
      .from(bookChapter)
      .where(and(eq(bookChapter.bookId, input.bookId), eq(bookChapter.id, input.chapterId))),
  )
  if (!ownsChapter) {
    return false
  }
  const scrollRatio = clampRatio(input.scrollRatio)
  const blockIndex =
    typeof input.blockIndex === 'number' &&
    Number.isInteger(input.blockIndex) &&
    input.blockIndex >= 0
      ? input.blockIndex
      : null
  const updatedAt = new Date()

  await db
    .insert(bookReadingProgress)
    .values({
      userId: ownerId,
      bookId: input.bookId,
      chapterId: input.chapterId,
      scrollRatio,
      blockIndex,
      updatedAt,
    })
    .onConflictDoUpdate({
      target: [bookReadingProgress.userId, bookReadingProgress.bookId],
      set: {
        chapterId: input.chapterId,
        scrollRatio,
        blockIndex,
        updatedAt,
      },
    })
  return true
}

export async function createBook(db: Database, data: BookInput): Promise<string> {
  const id = crypto.randomUUID()
  const at = new Date()
  await db.insert(book).values({
    id,
    name: data.name,
    author: data.author || null,
    cover: data.cover || null,
    intro: data.intro || null,
    status: data.status,
    createdAt: at,
    updatedAt: at,
  })
  return id
}

export async function updateBook(db: Database, id: string, data: BookInput): Promise<boolean> {
  if (!(await exists(db.select({ id: book.id }).from(book).where(eq(book.id, id))))) {
    return false
  }
  await db
    .update(book)
    .set({
      name: data.name,
      author: data.author || null,
      cover: data.cover || null,
      intro: data.intro || null,
      status: data.status,
      updatedAt: new Date(),
    })
    .where(eq(book.id, id))
  return true
}

export async function deleteBook(db: Database, id: string): Promise<boolean> {
  if (!(await exists(db.select({ id: book.id }).from(book).where(eq(book.id, id))))) {
    return false
  }
  // 不依赖外键级联：删得干净，也不受外键开关影响
  await db.batch([
    db.delete(bookCollectionBook).where(eq(bookCollectionBook.bookId, id)),
    db.delete(bookReadingState).where(eq(bookReadingState.bookId, id)),
    db.delete(bookReadingProgress).where(eq(bookReadingProgress.bookId, id)),
    db.delete(bookChapter).where(eq(bookChapter.bookId, id)),
    db.delete(bookVolume).where(eq(bookVolume.bookId, id)),
    db.delete(book).where(eq(book.id, id)),
  ])
  return true
}

export async function saveVolume(
  db: Database,
  bookId: string,
  data: VolumeInput,
): Promise<string | null> {
  if (data.id) {
    const owns = await exists(
      db
        .select({ id: bookVolume.id })
        .from(bookVolume)
        .where(and(eq(bookVolume.bookId, bookId), eq(bookVolume.id, data.id))),
    )
    if (!owns) {
      return null
    }
    await db.update(bookVolume).set({ name: data.name }).where(eq(bookVolume.id, data.id))
    return data.id
  }
  const highest = (
    await db
      .select({ max: max(bookVolume.sortOrder) })
      .from(bookVolume)
      .where(eq(bookVolume.bookId, bookId))
  )[0]?.max
  const id = crypto.randomUUID()
  await db.insert(bookVolume).values({ id, bookId, name: data.name, sortOrder: nextOrder(highest) })
  return id
}

/** 删除分卷不删章节：卷里的章节按原顺序挪到未分卷的末尾。 */
export async function deleteVolume(db: Database, bookId: string, id: string): Promise<boolean> {
  const owns = await exists(
    db
      .select({ id: bookVolume.id })
      .from(bookVolume)
      .where(and(eq(bookVolume.bookId, bookId), eq(bookVolume.id, id))),
  )
  if (!owns) {
    return false
  }
  const moving = await db
    .select({ id: bookChapter.id })
    .from(bookChapter)
    .where(eq(bookChapter.volumeId, id))
    .orderBy(asc(bookChapter.sortOrder))
  const looseHighest = (
    await db
      .select({ max: max(bookChapter.sortOrder) })
      .from(bookChapter)
      .where(and(eq(bookChapter.bookId, bookId), isNull(bookChapter.volumeId)))
  )[0]?.max
  const base = nextOrder(looseHighest)
  const statements: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
    db.delete(bookVolume).where(eq(bookVolume.id, id)),
    db.update(book).set({ updatedAt: new Date() }).where(eq(book.id, bookId)),
    ...moving.map((chapter, i) =>
      db
        .update(bookChapter)
        .set({ volumeId: null, sortOrder: base + i })
        .where(eq(bookChapter.id, chapter.id)),
    ),
  ]
  await db.batch(statements)
  return true
}

export async function moveVolume(
  db: Database,
  bookId: string,
  id: string,
  direction: MoveDirection,
) {
  const rows = await db
    .select({ id: bookVolume.id, sortOrder: bookVolume.sortOrder })
    .from(bookVolume)
    .where(eq(bookVolume.bookId, bookId))
    .orderBy(asc(bookVolume.sortOrder))
  await swapWithNeighbor(db, rows, id, direction, (volumeId, sortOrder) =>
    db.update(bookVolume).set({ sortOrder }).where(eq(bookVolume.id, volumeId)),
  )
}

export async function moveChapter(
  db: Database,
  bookId: string,
  id: string,
  direction: MoveDirection,
) {
  const chapter = (
    await db
      .select({ volumeId: bookChapter.volumeId })
      .from(bookChapter)
      .where(and(eq(bookChapter.bookId, bookId), eq(bookChapter.id, id)))
  )[0]
  if (!chapter) {
    return
  }
  // 只在同一组（未分卷或同一卷）里移动，不然挪过去也没有明确的落点
  const rows = await db
    .select({ id: bookChapter.id, sortOrder: bookChapter.sortOrder })
    .from(bookChapter)
    .where(
      and(
        eq(bookChapter.bookId, bookId),
        chapter.volumeId
          ? eq(bookChapter.volumeId, chapter.volumeId)
          : isNull(bookChapter.volumeId),
      ),
    )
    .orderBy(asc(bookChapter.sortOrder))
  await swapWithNeighbor(db, rows, id, direction, (chapterId, sortOrder) =>
    db.update(bookChapter).set({ sortOrder }).where(eq(bookChapter.id, chapterId)),
  )
}

/** 某一组（未分卷或某一卷）里追加一章时该用的排序值。 */
async function appendOrder(db: Database, bookId: string, volumeId: string | null) {
  const highest = (
    await db
      .select({ max: max(bookChapter.sortOrder) })
      .from(bookChapter)
      .where(
        and(
          eq(bookChapter.bookId, bookId),
          volumeId ? eq(bookChapter.volumeId, volumeId) : isNull(bookChapter.volumeId),
        ),
      )
  )[0]?.max
  return nextOrder(highest)
}

export async function saveChapter(
  db: Database,
  input: ChapterInput,
): Promise<{ id: string; wordCount: number } | null> {
  const at = new Date()
  const wordCount = countWords(input.content)
  const values = {
    volumeId: input.volumeId,
    title: input.title,
    content: input.content,
    wordCount,
    updatedAt: at,
  }

  const existing = input.id
    ? (
        await db
          .select({
            id: bookChapter.id,
            volumeId: bookChapter.volumeId,
            sortOrder: bookChapter.sortOrder,
          })
          .from(bookChapter)
          .where(and(eq(bookChapter.bookId, input.bookId), eq(bookChapter.id, input.id)))
      )[0]
    : undefined
  if (input.id && !existing) {
    return null
  }
  const bookRows = await db.select({ id: book.id }).from(book).where(eq(book.id, input.bookId))
  const volumeRows = input.volumeId
    ? await db
        .select({ id: bookVolume.id })
        .from(bookVolume)
        .where(and(eq(bookVolume.bookId, input.bookId), eq(bookVolume.id, input.volumeId)))
    : [{ id: '' }]
  if (!bookRows[0] || !volumeRows[0]) {
    return null
  }

  if (existing) {
    // 被挪去另一组时排到目标组的末尾，否则保持原来的位置
    const sortOrder =
      existing.volumeId === input.volumeId
        ? existing.sortOrder
        : await appendOrder(db, input.bookId, input.volumeId)
    await db
      .update(bookChapter)
      .set({ ...values, sortOrder })
      .where(eq(bookChapter.id, existing.id))
    await touch(db, input.bookId, at)
    return { id: existing.id, wordCount }
  }

  const id = crypto.randomUUID()
  await db.insert(bookChapter).values({
    id,
    bookId: input.bookId,
    ...values,
    sortOrder: await appendOrder(db, input.bookId, input.volumeId),
    createdAt: at,
  })
  await touch(db, input.bookId, at)
  return { id, wordCount }
}

export async function deleteChapter(db: Database, bookId: string, id: string): Promise<boolean> {
  const owns = await exists(
    db
      .select({ id: bookChapter.id })
      .from(bookChapter)
      .where(and(eq(bookChapter.bookId, bookId), eq(bookChapter.id, id))),
  )
  if (!owns) {
    return false
  }
  await db.batch([
    db
      .delete(bookReadingProgress)
      .where(and(eq(bookReadingProgress.bookId, bookId), eq(bookReadingProgress.chapterId, id))),
    db.delete(bookChapter).where(eq(bookChapter.id, id)),
    db.update(book).set({ updatedAt: new Date() }).where(eq(book.id, bookId)),
  ])
  return true
}

export function exportChapters(db: Database, bookId: string, ids: string[]) {
  return db
    .select({ id: bookChapter.id, content: bookChapter.content })
    .from(bookChapter)
    .where(and(eq(bookChapter.bookId, bookId), inArray(bookChapter.id, ids)))
}

export async function getChapter(
  db: Database,
  bookId: string,
  id: string,
): Promise<ChapterContent['chapter'] | null> {
  const chapter = (
    await db
      .select({
        id: bookChapter.id,
        title: bookChapter.title,
        content: bookChapter.content,
        wordCount: bookChapter.wordCount,
        volumeId: bookChapter.volumeId,
      })
      .from(bookChapter)
      .where(and(eq(bookChapter.bookId, bookId), eq(bookChapter.id, id)))
  )[0]
  return chapter ?? null
}

/** TXT 导入：按全书现有最大排序值继续往后排，保证新章节接在末尾。 */
export async function importChaptersBatch(
  db: Database,
  bookId: string,
  volumeId: string | null,
  chapters: { title: string; content: string }[],
): Promise<number> {
  const bookRows = await db.select({ id: book.id }).from(book).where(eq(book.id, bookId))
  if (!bookRows[0]) {
    throw new Error('图书不存在')
  }
  if (volumeId) {
    const volumeRows = await db
      .select({ id: bookVolume.id })
      .from(bookVolume)
      .where(and(eq(bookVolume.bookId, bookId), eq(bookVolume.id, volumeId)))
    if (!volumeRows[0]) {
      throw new Error('分卷不存在')
    }
  }
  const start =
    (
      await db
        .select({ max: max(bookChapter.sortOrder) })
        .from(bookChapter)
        .where(eq(bookChapter.bookId, bookId))
    )[0]?.max ?? -1
  const at = new Date()
  const statements: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
    db.update(book).set({ updatedAt: at }).where(eq(book.id, bookId)),
    ...chapters.map((chapter, i) =>
      db.insert(bookChapter).values({
        id: crypto.randomUUID(),
        bookId,
        volumeId,
        title: chapter.title,
        content: chapter.content,
        wordCount: countWords(chapter.content),
        sortOrder: start + 1 + i,
        createdAt: at,
        updatedAt: at,
      }),
    ),
  ]
  await db.batch(statements)
  return chapters.length
}
