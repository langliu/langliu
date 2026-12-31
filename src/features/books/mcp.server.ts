import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { Database } from '~/lib/db.server'
import { errorContent, jsonContent } from '~/lib/mcp-response'

import { isValidCoverUrl } from './images'
import {
  type BookDetail,
  bookStatuses,
  bookStatusLabels,
  chapterContent,
  readingOrder,
} from './model'
import {
  createBook,
  deleteChapter,
  deleteBook,
  deleteVolume,
  getChapter,
  getBook,
  importChaptersBatch,
  listBooks,
  moveChapter,
  moveVolume,
  saveChapter,
  saveVolume,
  updateBook,
} from './store.server'

const coverSchema = z
  .string()
  .trim()
  .max(500)
  .refine(isValidCoverUrl, { error: '封面需要是合法的图片 URL 或站内 /covers/ 路径' })

async function resolveBook(db: Database, ref: string) {
  const trimmed = ref.trim()
  const direct = await getBook(db, trimmed)
  if (direct) return direct

  const all = await listBooks(db)
  const matched = all.filter((item) => item.name === trimmed)
  if (matched.length === 1) {
    const detail = await getBook(db, matched[0].id)
    if (detail) return detail
  }
  if (matched.length > 1) {
    throw new Error(`存在多本同名图书「${trimmed}」，请改用图书 ID。`)
  }
  throw new Error(`找不到图书「${trimmed}」（支持传图书 ID 或书名）。`)
}

function resolveVolume(detail: BookDetail, ref: string) {
  const trimmed = ref.trim()
  const byId = detail.volumes.find((vol) => vol.id === trimmed)
  if (byId) return byId
  const byName = detail.volumes.filter((vol) => vol.name === trimmed)
  if (byName.length === 1) return byName[0]
  if (byName.length > 1) {
    throw new Error(`存在多个同名分卷「${trimmed}」，请改用分卷 ID。`)
  }
  throw new Error(`在《${detail.name}》中找不到分卷「${trimmed}」（支持传分卷 ID 或分卷名）。`)
}

function resolveChapter(detail: BookDetail, ref: string) {
  const trimmed = ref.trim()
  const ordered = readingOrder(detail)

  const byId = ordered.find((ch) => ch.id === trimmed)
  if (byId) return byId

  if (/^\d+$/.test(trimmed)) {
    const index = Number(trimmed)
    const byIndex = ordered.find((ch) => ch.index === index)
    if (byIndex) return byIndex
  }

  const byTitle = ordered.filter((ch) => ch.title === trimmed)
  if (byTitle.length === 1) return byTitle[0]
  if (byTitle.length > 1) {
    throw new Error(`存在多个同名章节「${trimmed}」，请改用章节 ID 或章节序号。`)
  }
  throw new Error(
    `在《${detail.name}》中找不到章节「${trimmed}」（支持传章节 ID、阅读序号如 1 或章节标题）。`,
  )
}

export function registerBookMcpTools(server: McpServer, db: Database) {
  server.registerTool(
    'list_books',
    {
      title: '列出全部图书',
      description: '列出书架中的图书，支持按状态或关键词（书名/作者）筛选。',
      inputSchema: {
        status: z.enum(bookStatuses).optional(),
        query: z.string().trim().min(1).optional(),
      },
    },
    async ({ status, query }) => {
      try {
        const all = await listBooks(db)
        const needle = query?.toLowerCase()
        const filtered = all.filter((item) => {
          if (status && item.status !== status) return false
          if (
            needle &&
            ![item.name, item.author ?? ''].some((v) => v.toLowerCase().includes(needle))
          ) {
            return false
          }
          return true
        })
        return jsonContent(
          filtered.map((item) => ({
            id: item.id,
            name: item.name,
            author: item.author,
            status: item.status,
            statusLabel: bookStatusLabels[item.status],
            chapterCount: item.chapterCount,
            wordCount: item.wordCount,
            updatedAt: new Date(item.updatedAt).toISOString(),
          })),
        )
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '列出图书失败')
      }
    },
  )

  server.registerTool(
    'get_book',
    {
      title: '查看图书详情与目录',
      description: '获取图书的简介、元信息、未分卷章节以及各分卷目录。支持传图书 ID 或书名。',
      inputSchema: {
        book: z.string().trim().min(1),
      },
    },
    async ({ book: bookRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        return jsonContent({
          ...detail,
          statusLabel: bookStatusLabels[detail.status],
          createdAt: new Date(detail.createdAt).toISOString(),
          updatedAt: new Date(detail.updatedAt).toISOString(),
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '获取图书详情失败')
      }
    },
  )

  server.registerTool(
    'create_book',
    {
      title: '新建图书',
      description: '在书架中创建一本新图书。',
      inputSchema: {
        name: z.string().trim().min(1).max(100),
        author: z.string().trim().max(50).optional(),
        cover: coverSchema.optional(),
        intro: z.string().trim().max(2000).optional(),
        status: z.enum(bookStatuses).default('serializing'),
      },
    },
    async ({ name, author, cover, intro, status }) => {
      try {
        const id = await createBook(db, { name, author, cover, intro, status })
        return jsonContent({
          ok: true,
          id,
          name,
          author: author || null,
          status,
          statusLabel: bookStatusLabels[status],
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '创建图书失败')
      }
    },
  )

  server.registerTool(
    'update_book',
    {
      title: '更新图书信息',
      description: '局部更新图书的书名、作者、封面、简介或连载状态。支持传图书 ID 或书名。',
      inputSchema: {
        book: z.string().trim().min(1),
        name: z.string().trim().min(1).max(100).optional(),
        author: z.string().trim().max(50).nullable().optional(),
        cover: coverSchema.nullable().optional(),
        intro: z.string().trim().max(2000).nullable().optional(),
        status: z.enum(bookStatuses).optional(),
      },
    },
    async ({ book: bookRef, name, author, cover, intro, status }) => {
      try {
        const existing = await resolveBook(db, bookRef)
        const nextName = name ?? existing.name
        const nextAuthor =
          author === undefined ? (existing.author ?? undefined) : (author ?? undefined)
        const nextCover = cover === undefined ? (existing.cover ?? undefined) : (cover ?? undefined)
        const nextIntro = intro === undefined ? (existing.intro ?? undefined) : (intro ?? undefined)
        const nextStatus = status ?? existing.status
        await updateBook(db, existing.id, {
          name: nextName,
          author: nextAuthor,
          cover: nextCover,
          intro: nextIntro,
          status: nextStatus,
        })
        return jsonContent({
          ok: true,
          id: existing.id,
          name: nextName,
          author: nextAuthor ?? null,
          status: nextStatus,
          statusLabel: bookStatusLabels[nextStatus],
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '更新图书失败')
      }
    },
  )

  server.registerTool(
    'delete_book',
    {
      title: '删除图书',
      description: '永久删除指定图书及其所有分卷和章节（不可撤销）。支持传图书 ID 或书名。',
      inputSchema: {
        book: z.string().trim().min(1),
      },
    },
    async ({ book: bookRef }) => {
      try {
        const existing = await resolveBook(db, bookRef)
        await deleteBook(db, existing.id)
        return jsonContent({ ok: true, deletedBook: { id: existing.id, name: existing.name } })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '删除图书失败')
      }
    },
  )

  server.registerTool(
    'save_book_volume',
    {
      title: '新建或重命名分卷',
      description: '为图书新建分卷，或传入 volume（原分卷 ID/名称）进行重命名。',
      inputSchema: {
        book: z.string().trim().min(1),
        name: z.string().trim().min(1).max(100),
        volume: z.string().trim().min(1).optional().describe('传原分卷 ID 或分卷名表示重命名'),
      },
    },
    async ({ book: bookRef, name, volume: volumeRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const targetVolume = volumeRef ? resolveVolume(detail, volumeRef) : undefined
        const id = await saveVolume(db, detail.id, { id: targetVolume?.id, name })
        if (!id) return errorContent('保存分卷失败：未找到目标分卷。')
        return jsonContent({
          ok: true,
          bookId: detail.id,
          bookName: detail.name,
          volumeId: id,
          name,
          action: targetVolume ? 'renamed' : 'created',
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '保存分卷失败')
      }
    },
  )

  server.registerTool(
    'delete_book_volume',
    {
      title: '删除分卷',
      description: '删除指定分卷；卷内章节不会删除，会自动移至未分卷末尾。',
      inputSchema: {
        book: z.string().trim().min(1),
        volume: z.string().trim().min(1),
      },
    },
    async ({ book: bookRef, volume: volumeRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const target = resolveVolume(detail, volumeRef)
        await deleteVolume(db, detail.id, target.id)
        return jsonContent({
          ok: true,
          bookName: detail.name,
          deletedVolume: { id: target.id, name: target.name },
          movedChaptersToLoose: target.chapters.length,
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '删除分卷失败')
      }
    },
  )

  server.registerTool(
    'move_book_volume',
    {
      title: '调整分卷顺序',
      description: '将指定分卷向上或向下移动一位。',
      inputSchema: {
        book: z.string().trim().min(1),
        volume: z.string().trim().min(1),
        direction: z.enum(['up', 'down']),
      },
    },
    async ({ book: bookRef, volume: volumeRef, direction }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const target = resolveVolume(detail, volumeRef)
        await moveVolume(db, detail.id, target.id, direction)
        return jsonContent({ ok: true, volumeId: target.id, name: target.name, direction })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '移动分卷失败')
      }
    },
  )

  server.registerTool(
    'get_book_chapter',
    {
      title: '读取章节正文',
      description:
        '读取指定章节的完整正文、字数和前后章链接。chapter 支持传 UUID、阅读序号（如 1）或章节标题。',
      inputSchema: {
        book: z.string().trim().min(1),
        chapter: z.string().trim().min(1),
      },
    },
    async ({ book: bookRef, chapter: chapterRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const target = resolveChapter(detail, chapterRef)
        const chapter = await getChapter(db, detail.id, target.id)
        const content = chapter && chapterContent(detail, chapter)
        if (!content) return errorContent('章节不存在。')
        return jsonContent(content)
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '读取章节失败')
      }
    },
  )

  server.registerTool(
    'create_book_chapter',
    {
      title: '新建章节',
      description: '在图书中追加新章节；可指定所属分卷（ID 或分卷名），不传则放入未分卷。',
      inputSchema: {
        book: z.string().trim().min(1),
        title: z.string().trim().min(1).max(200),
        content: z.string().max(300000).default(''),
        volume: z.string().trim().min(1).nullable().optional(),
      },
    },
    async ({ book: bookRef, title, content, volume: volumeRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const volumeId = volumeRef ? resolveVolume(detail, volumeRef).id : null
        const saved = await saveChapter(db, {
          bookId: detail.id,
          volumeId,
          title,
          content,
        })
        if (!saved) return errorContent('创建章节失败：图书或分卷不存在。')
        return jsonContent({
          ok: true,
          bookId: detail.id,
          bookName: detail.name,
          chapterId: saved.id,
          volumeId,
          title,
          wordCount: saved.wordCount,
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '创建章节失败')
      }
    },
  )

  server.registerTool(
    'update_book_chapter',
    {
      title: '更新章节',
      description:
        '局部更新章节的标题、正文或所属分卷（传 volume: null 可移至未分卷）。chapter 支持传 UUID、阅读序号或标题。',
      inputSchema: {
        book: z.string().trim().min(1),
        chapter: z.string().trim().min(1),
        title: z.string().trim().min(1).max(200).optional(),
        content: z.string().max(300000).optional(),
        volume: z.string().trim().min(1).nullable().optional(),
      },
    },
    async ({ book: bookRef, chapter: chapterRef, title, content, volume: volumeRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const target = resolveChapter(detail, chapterRef)
        const full = await getChapter(db, detail.id, target.id)
        if (!full) return errorContent('章节不存在。')

        const nextVolumeId =
          volumeRef === undefined
            ? full.volumeId
            : volumeRef === null
              ? null
              : resolveVolume(detail, volumeRef).id
        const nextTitle = title ?? full.title
        const nextContent = content ?? full.content

        const saved = await saveChapter(db, {
          bookId: detail.id,
          id: target.id,
          volumeId: nextVolumeId,
          title: nextTitle,
          content: nextContent,
        })
        if (!saved) return errorContent('更新章节失败。')
        return jsonContent({
          ok: true,
          bookId: detail.id,
          chapterId: saved.id,
          volumeId: nextVolumeId,
          title: nextTitle,
          wordCount: saved.wordCount,
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '更新章节失败')
      }
    },
  )

  server.registerTool(
    'delete_book_chapter',
    {
      title: '删除章节',
      description: '永久删除指定章节。chapter 支持传 UUID、阅读序号或标题。',
      inputSchema: {
        book: z.string().trim().min(1),
        chapter: z.string().trim().min(1),
      },
    },
    async ({ book: bookRef, chapter: chapterRef }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const target = resolveChapter(detail, chapterRef)
        await deleteChapter(db, detail.id, target.id)
        return jsonContent({
          ok: true,
          bookName: detail.name,
          deletedChapter: { id: target.id, index: target.index, title: target.title },
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '删除章节失败')
      }
    },
  )

  server.registerTool(
    'move_book_chapter',
    {
      title: '调整章节顺序',
      description: '在当前所属分组（未分卷或同一分卷）内将章节上移或下移一位。',
      inputSchema: {
        book: z.string().trim().min(1),
        chapter: z.string().trim().min(1),
        direction: z.enum(['up', 'down']),
      },
    },
    async ({ book: bookRef, chapter: chapterRef, direction }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const target = resolveChapter(detail, chapterRef)
        await moveChapter(db, detail.id, target.id, direction)
        return jsonContent({
          ok: true,
          chapterId: target.id,
          title: target.title,
          direction,
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '移动章节失败')
      }
    },
  )

  server.registerTool(
    'import_book_chapters',
    {
      title: '批量导入章节',
      description: '一次性按顺序向图书（或指定分卷）末尾追加多个章节。',
      inputSchema: {
        book: z.string().trim().min(1),
        volume: z.string().trim().min(1).nullable().optional(),
        chapters: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(200),
              content: z.string().max(300000).default(''),
            }),
          )
          .min(1)
          .max(100),
      },
    },
    async ({ book: bookRef, volume: volumeRef, chapters }) => {
      try {
        const detail = await resolveBook(db, bookRef)
        const volumeId = volumeRef ? resolveVolume(detail, volumeRef).id : null
        const imported = await importChaptersBatch(db, detail.id, volumeId, chapters)
        return jsonContent({
          ok: true,
          bookId: detail.id,
          bookName: detail.name,
          volumeId,
          imported,
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '批量导入章节失败')
      }
    },
  )
}
