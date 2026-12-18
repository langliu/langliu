import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { novelStatuses } from '../../src/features/novels/model'
import { user } from './auth'

export const novel = sqliteTable('novel', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  author: text('author'),
  cover: text('cover'),
  intro: text('intro'),
  status: text('status', { enum: novelStatuses }).notNull().default('serializing'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

export const novelVolume = sqliteTable(
  'novel_volume',
  {
    id: text('id').primaryKey(),
    novelId: text('novel_id')
      .notNull()
      .references(() => novel.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('novel_volume_novel_idx').on(table.novelId, table.sortOrder)],
)

// volumeId 为空表示这一章没有分卷；sortOrder 只在同一小说的同一组（未分卷或某一卷）内比较
export const novelChapter = sqliteTable(
  'novel_chapter',
  {
    id: text('id').primaryKey(),
    novelId: text('novel_id')
      .notNull()
      .references(() => novel.id, { onDelete: 'cascade' }),
    volumeId: text('volume_id').references(() => novelVolume.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    wordCount: integer('word_count').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [index('novel_chapter_novel_idx').on(table.novelId, table.sortOrder)],
)

export const novelReadingProgress = sqliteTable(
  'novel_reading_progress',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    novelId: text('novel_id')
      .notNull()
      .references(() => novel.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => novelChapter.id, { onDelete: 'cascade' }),
    scrollRatio: real('scroll_ratio').notNull().default(0),
    blockIndex: integer('block_index'),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.novelId] }),
    index('novel_reading_progress_user_updated_idx').on(table.userId, table.updatedAt),
  ],
)
