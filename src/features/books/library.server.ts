import { and, eq, sql } from 'drizzle-orm'

import {
  book,
  bookChapter,
  bookCollection,
  bookCollectionBook,
  bookReadingProgress,
  bookReadingState,
  bookVolume,
} from '../../../db/schema/books'
import type { Database } from '../../lib/db.server'
import type { LibraryAction } from './functions'
import type { Library } from './library'

const owned = (id: string, ownerId: string) =>
  and(eq(bookCollection.id, id), eq(bookCollection.userId, ownerId))

/**
 * 全书百分比只看阅读进度：当前章在全书阅读顺序里的位置加上章内滚动比例，按章平均折算。
 * 手动标记的“读完”不算进去；没打开过的书没有进度记录，也就没有百分比。
 */
function readPercent(db: Database, ownerId: string) {
  // 阅读顺序与 getBook 一致：未分卷的章节在前，其后按分卷顺序，组内按章节顺序
  return db.all<{ bookId: string; position: number; total: number; scrollRatio: number }>(sql`
    with ranked as (
      select c.id, c.novel_id,
        row_number() over (
          partition by c.novel_id
          order by c.volume_id is not null, v.sort_order, v.name, c.sort_order, c.title
        ) as position,
        count(*) over (partition by c.novel_id) as total
      from ${bookChapter} c
      left join ${bookVolume} v on v.id = c.volume_id
      join ${bookReadingProgress} p on p.novel_id = c.novel_id and p.user_id = ${ownerId}
    )
    select r.novel_id as bookId, r.position, r.total, p.scroll_ratio as scrollRatio
    from ranked r
    join ${bookReadingProgress} p on p.chapter_id = r.id and p.user_id = ${ownerId}
  `)
}

export async function getLibrary(db: Database, ownerId: string): Promise<Library> {
  // 四条固定查询，不随藏书和书的数量增加；各列表都按 rowid 即创建顺序排
  const [collections, members, states, progress] = await Promise.all([
    db
      .select({ id: bookCollection.id, name: bookCollection.name })
      .from(bookCollection)
      .where(eq(bookCollection.userId, ownerId))
      .orderBy(sql`rowid`),
    db
      .select({
        collectionId: bookCollectionBook.collectionId,
        bookId: bookCollectionBook.bookId,
      })
      .from(bookCollectionBook)
      .innerJoin(bookCollection, eq(bookCollection.id, bookCollectionBook.collectionId))
      .where(eq(bookCollection.userId, ownerId))
      .orderBy(sql`${bookCollectionBook}.rowid`),
    db
      .select({ bookId: bookReadingState.bookId, state: bookReadingState.state })
      .from(bookReadingState)
      .where(eq(bookReadingState.userId, ownerId))
      .orderBy(sql`rowid`),
    readPercent(db, ownerId),
  ])

  const bookIds = new Map<string, string[]>()
  for (const row of members) {
    const list = bookIds.get(row.collectionId)
    if (list) {
      list.push(row.bookId)
    } else {
      bookIds.set(row.collectionId, [row.bookId])
    }
  }

  return {
    collections: collections.map(({ id, name }) => ({ id, name, bookIds: bookIds.get(id) ?? [] })),
    wanted: states.filter((row) => row.state === 'wanted').map((row) => row.bookId),
    finished: states.filter((row) => row.state === 'finished').map((row) => row.bookId),
    // 0 - 100，保留两位小数
    percent: Object.fromEntries(
      progress.map((row) => [
        row.bookId,
        Math.round(((row.position - 1 + row.scrollRatio) / row.total) * 10000) / 100,
      ]),
    ),
  }
}

/** 藏书不存在或不属于当前用户、书不存在时返回 false。删掉藏书只去掉归属关系，不动书。 */
export async function changeLibrary(
  db: Database,
  ownerId: string,
  action: LibraryAction,
): Promise<boolean> {
  switch (action.type) {
    case 'create': {
      const id = crypto.randomUUID()
      const create = db.insert(bookCollection).values({ id, userId: ownerId, name: action.name })
      if (action.bookId === undefined) {
        await create
      } else {
        const [found] = await db
          .select({ id: book.id })
          .from(book)
          .where(eq(book.id, action.bookId))
        if (!found) return false
        // 弹窗新建时一并加入当前图书，写入失败不会留下空书单。
        await db.batch([
          create,
          db.insert(bookCollectionBook).values({ collectionId: id, bookId: action.bookId }),
        ])
      }
      return true
    }
    case 'rename': {
      const renamed = await db
        .update(bookCollection)
        .set({ name: action.name })
        .where(owned(action.id, ownerId))
        .returning({ id: bookCollection.id })
      return Boolean(renamed[0])
    }
    case 'delete': {
      // 里面的书只是解除归属，由外键级联清掉归属关系
      const deleted = await db
        .delete(bookCollection)
        .where(owned(action.id, ownerId))
        .returning({ id: bookCollection.id })
      return Boolean(deleted[0])
    }
    case 'membership': {
      const [[collection], [found]] = await Promise.all([
        db.select({ id: bookCollection.id }).from(bookCollection).where(owned(action.id, ownerId)),
        db.select({ id: book.id }).from(book).where(eq(book.id, action.bookId)),
      ])
      if (!collection || !found) {
        return false
      }
      if (action.enabled) {
        await db
          .insert(bookCollectionBook)
          .values({ collectionId: action.id, bookId: action.bookId })
          .onConflictDoNothing()
      } else {
        await db
          .delete(bookCollectionBook)
          .where(
            and(
              eq(bookCollectionBook.collectionId, action.id),
              eq(bookCollectionBook.bookId, action.bookId),
            ),
          )
      }
      return true
    }
    case 'wanted':
    case 'finished': {
      const [found] = await db.select({ id: book.id }).from(book).where(eq(book.id, action.bookId))
      if (!found) {
        return false
      }
      const mine = and(
        eq(bookReadingState.userId, ownerId),
        eq(bookReadingState.bookId, action.bookId),
      )
      if (action.enabled) {
        // 每人每本书只有一条：标记一种就自动取消另一种
        await db
          .insert(bookReadingState)
          .values({ userId: ownerId, bookId: action.bookId, state: action.type })
          .onConflictDoUpdate({
            target: [bookReadingState.userId, bookReadingState.bookId],
            set: { state: action.type },
          })
      } else {
        // 只取消传入的那种标记，不动另一种
        await db.delete(bookReadingState).where(and(mine, eq(bookReadingState.state, action.type)))
      }
      return true
    }
  }
}
