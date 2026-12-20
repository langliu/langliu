import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { user } from './auth'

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
    // 为空表示未读；同步更新文章时不会改动已读和收藏状态
    readAt: integer('read_at', { mode: 'timestamp' }),
    starredAt: integer('starred_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [
    uniqueIndex('rss_article_feed_guid_idx').on(table.feedId, table.guid),
    index('rss_article_feed_published_idx').on(table.feedId, table.publishedAt),
  ],
)
