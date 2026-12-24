import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import type { GenerateOptions } from '../../src/features/image/model'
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
    options: text('options', { mode: 'json' }).$type<GenerateOptions>(),
    batchId: text('batch_id'),
    /** 请求档位或自定义尺寸 */
    size: text('size').notNull(),
    /** 模型实际返回的 宽x高 */
    resolution: text('resolution').notNull().default(''),
    model: text('model').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [index('generated_image_owner_created_idx').on(table.ownerId, table.createdAt)],
)
