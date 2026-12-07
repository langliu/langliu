import { sql } from 'drizzle-orm'
import {
  type AnySQLiteColumn,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

import { novelStatuses } from './novel-utils'
import { taskPriorities, taskStatuses } from './plan-model'

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull(),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
})

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp' }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp' }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

export const category = sqliteTable('category', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
})

export const subcategory = sqliteTable('subcategory', {
  id: text('id').primaryKey(),
  categoryId: text('category_id')
    .notNull()
    .references(() => category.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
})

export const navLink = sqliteTable('nav_link', {
  id: text('id').primaryKey(),
  subcategoryId: text('subcategory_id')
    .notNull()
    .references(() => subcategory.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
})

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

export const novelVolume = sqliteTable('novel_volume', {
  id: text('id').primaryKey(),
  novelId: text('novel_id')
    .notNull()
    .references(() => novel.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
})

export const planProject = sqliteTable(
  'plan_project',
  {
    id: text('id').primaryKey().notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
  },
  (table) => [index('plan_project_owner_idx').on(table.ownerId)],
)

export const planTask = sqliteTable(
  'plan_task',
  {
    id: text('id').primaryKey().notNull(),
    projectId: text('project_id')
      .notNull()
      .references(() => planProject.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status', { enum: taskStatuses }).notNull().default('todo'),
    priority: text('priority', { enum: taskPriorities }).notNull().default('none'),
    dueDate: text('due_date'),
    createdAt: integer('created_at').notNull(),
    number: integer('number').notNull(),
    tags: text('tags', { mode: 'json' }).$type<string[]>().notNull().default([]),
    parentId: text('parent_id').references((): AnySQLiteColumn => planTask.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('plan_task_project_id_idx').on(table.projectId, table.id),
    uniqueIndex('plan_task_number_idx').on(table.number),
    index('plan_task_parent_idx').on(table.parentId),
    check('plan_task_number_check', sql`${table.number} > 0`),
    check(
      'plan_task_status_check',
      sql`${table.status} IN ('backlog', 'todo', 'in_progress', 'done')`,
    ),
    check(
      'plan_task_priority_check',
      sql`${table.priority} IN ('none', 'low', 'medium', 'high', 'urgent')`,
    ),
  ],
)

export const planTaskSequence = sqliteTable(
  'plan_task_sequence',
  {
    id: text('id').primaryKey().notNull(),
    lastNumber: integer('last_number').notNull(),
  },
  (table) => [check('plan_task_sequence_singleton_check', sql`${table.id} = 'task'`)],
)

export const planTaskRelation = sqliteTable(
  'plan_task_relation',
  {
    id: text('id').primaryKey().notNull(),
    projectId: text('project_id').notNull(),
    taskAId: text('task_a_id').notNull(),
    taskBId: text('task_b_id').notNull(),
  },
  (table) => [
    uniqueIndex('plan_task_relation_pair_idx').on(table.taskAId, table.taskBId),
    index('plan_task_relation_b_idx').on(table.taskBId),
    index('plan_task_relation_project_idx').on(table.projectId),
    check('plan_task_relation_order_check', sql`${table.taskAId} < ${table.taskBId}`),
    foreignKey({
      name: 'plan_task_relation_a_fk',
      columns: [table.projectId, table.taskAId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'plan_task_relation_b_fk',
      columns: [table.projectId, table.taskBId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
  ],
)

export const planTaskDependency = sqliteTable(
  'plan_task_dependency',
  {
    id: text('id').primaryKey().notNull(),
    projectId: text('project_id').notNull(),
    blockerTaskId: text('blocker_task_id').notNull(),
    blockedTaskId: text('blocked_task_id').notNull(),
  },
  (table) => [
    uniqueIndex('plan_task_dependency_pair_idx').on(
      table.projectId,
      table.blockerTaskId,
      table.blockedTaskId,
    ),
    index('plan_task_dependency_blocked_idx').on(table.projectId, table.blockedTaskId),
    check('plan_task_dependency_self_check', sql`${table.blockerTaskId} <> ${table.blockedTaskId}`),
    foreignKey({
      name: 'plan_task_dependency_blocker_fk',
      columns: [table.projectId, table.blockerTaskId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'plan_task_dependency_blocked_fk',
      columns: [table.projectId, table.blockedTaskId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
  ],
)

// volumeId 为空表示这一章没有分卷；sortOrder 只在同一小说的同一组（未分卷或某一卷）内比较
export const novelChapter = sqliteTable('novel_chapter', {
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
})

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

export const rssFeed = sqliteTable(
  'rss_feed',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    url: text('url').notNull(),
    siteUrl: text('site_url').notNull().default(''),
    description: text('description').notNull().default(''),
    lastFetchedAt: integer('last_fetched_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [uniqueIndex('rss_feed_owner_url_idx').on(table.ownerId, table.url)],
)

export const rssArticle = sqliteTable(
  'rss_article',
  {
    id: text('id').primaryKey(),
    feedId: text('feed_id')
      .notNull()
      .references(() => rssFeed.id, { onDelete: 'cascade' }),
    guid: text('guid').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull().default(''),
    summary: text('summary').notNull().default(''),
    content: text('content'),
    publishedAt: integer('published_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [
    uniqueIndex('rss_article_feed_guid_idx').on(table.feedId, table.guid),
    index('rss_article_feed_published_idx').on(table.feedId, table.publishedAt),
  ],
)
