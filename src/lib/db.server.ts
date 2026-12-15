import { env } from 'cloudflare:workers'
import { drizzle } from 'drizzle-orm/d1'

// 定时任务也从这里建库，独立打包时不依赖路径别名。
import * as schema from '../../db/schema'

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema })
}

export function getDb() {
  return createDb(env.DB)
}

export type Database = ReturnType<typeof createDb>
