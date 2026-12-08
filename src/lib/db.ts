import * as schema from '@schema'
import { env } from 'cloudflare:workers'
import { drizzle } from 'drizzle-orm/d1'

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema })
}

export function getDb() {
  return createDb(env.DB)
}
