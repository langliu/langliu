import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { bookStatuses } from '../../src/features/books/model'
import { user } from './auth'

export const bookReadingStates = ['wanted', 'finished'] as const

// 表名、列名和索引名沿用旧的 novel_*：线上库不迁移，这里只改代码里的标识符
export const book = sqliteTable('novel', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  author: text('author'),
  cover: text('cover'),
  intro: text('intro'),
  status: text('status', { enum: bookStatuses }).notNull().default('serializing'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

export const bookVolume = sqliteTable(
  'novel_volume',
  {
    id: text('id').primaryKey(),
    bookId: text('novel_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('novel_volume_novel_idx').on(table.bookId, table.sortOrder)],
)

// volumeId 为空表示这一章没有分卷；sortOrder 只在同一图书的同一组（未分卷或某一卷）内比较
export const bookChapter = sqliteTable(
  'novel_chapter',
  {
    id: text('id').primaryKey(),
    bookId: text('novel_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    volumeId: text('volume_id').references(() => bookVolume.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    wordCount: integer('word_count').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [index('novel_chapter_novel_idx').on(table.bookId, table.sortOrder)],
)

export const bookReadingProgress = sqliteTable(
  'novel_reading_progress',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    bookId: text('novel_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => bookChapter.id, { onDelete: 'cascade' }),
    scrollRatio: real('scroll_ratio').notNull().default(0),
    blockIndex: integer('block_index'),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.bookId] }),
    index('novel_reading_progress_user_updated_idx').on(table.userId, table.updatedAt),
  ],
)

/** 藏书（对应 Apple Books 的藏书架），按用户隔离；删掉藏书不删书。列表按 rowid 即创建顺序排。 */
export const bookCollection = sqliteTable(
  'novel_collection',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
  },
  (table) => [index('novel_collection_user_idx').on(table.userId)],
)

// 一本书可以放进多个藏书，一个藏书也可以放多本书
export const bookCollectionBook = sqliteTable(
  'novel_collection_book',
  {
    collectionId: text('collection_id')
      .notNull()
      .references(() => bookCollection.id, { onDelete: 'cascade' }),
    bookId: text('novel_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.collectionId, table.bookId] })],
)

/** 欲读 / 读完：每人每本书最多一条，所以两者互斥。 */
export const bookReadingState = sqliteTable(
  'novel_reading_state',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    bookId: text('novel_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    state: text('state', { enum: bookReadingStates }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.bookId] })],
)
