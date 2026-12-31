import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'

import { generatedImage } from '../../../db/schema/image'
import type { Database } from '../../lib/db.server'

const LIST_LIMIT = 200

export function loadGallery(db: Database, ownerId: string) {
  return db
    .select()
    .from(generatedImage)
    .where(eq(generatedImage.ownerId, ownerId))
    .orderBy(desc(generatedImage.createdAt))
    .limit(LIST_LIMIT)
}

// 侧栏计数和复用记录都限定在历史页可见的最近 200 张。
export async function countGallery(db: Database, ownerId: string) {
  const visible = db
    .select({ one: sql<number>`1`.as('one') })
    .from(generatedImage)
    .where(eq(generatedImage.ownerId, ownerId))
    .limit(LIST_LIMIT)
    .as('visible')
  const [row] = await db.select({ total: count() }).from(visible)
  return row.total
}

export async function loadReuseImage(db: Database, ownerId: string, id: string) {
  const owned = eq(generatedImage.ownerId, ownerId)
  const recent = db
    .select({ id: generatedImage.id })
    .from(generatedImage)
    .where(owned)
    .orderBy(desc(generatedImage.createdAt))
    .limit(LIST_LIMIT)
  const [image] = await db
    .select()
    .from(generatedImage)
    .where(and(owned, eq(generatedImage.id, id), inArray(generatedImage.id, recent)))
    .limit(1)
  return image ?? null
}
