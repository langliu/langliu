import * as schema from '@schema'
import { env } from 'cloudflare:workers'
import { drizzle } from 'drizzle-orm/d1'

export function getDb() {
  return drizzle(env.DB, { schema })
}
