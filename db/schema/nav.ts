import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { user } from './auth'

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

function siteOwner() {
  return {
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    linkId: text('link_id')
      .notNull()
      .references(() => navLink.id, { onDelete: 'cascade' }),
  }
}

export const navVisit = sqliteTable(
  'nav_visit',
  {
    ...siteOwner(),
    day: integer('day').notNull(),
    clicks: integer('clicks').notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.day, table.linkId] })],
)

export const navPin = sqliteTable(
  'nav_pin',
  {
    ...siteOwner(),
    pinnedAt: integer('pinned_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.linkId] })],
)
