import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { user } from './auth'

export const generatedImage = sqliteTable(
  'generated_image',
  {
    // 同时是 R2 对象名：<uuid>.<ext>
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    prompt: text('prompt').notNull(),
    /** 请求的分辨率档位（1K / 1.5K / 2K） */
    size: text('size').notNull(),
    /** 模型实际返回的 宽x高 */
    resolution: text('resolution').notNull().default(''),
    model: text('model').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [index('generated_image_owner_created_idx').on(table.ownerId, table.createdAt)],
)
