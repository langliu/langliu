import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** 全局键值配置（如第三方服务的 API Key），登录后在设置页维护 */
export const appSetting = sqliteTable('app_setting', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})
