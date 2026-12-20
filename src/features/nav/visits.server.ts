import { navPin, navVisit } from '@schema'
import { and, eq, gt, lte, sql } from 'drizzle-orm'

import type { Database } from '~/lib/db.server'

import { siteLimit, visitWindow } from './frequent'

// UTC day buckets keep devices in different time zones on the same ranking.
const today = () => Math.floor(Date.now() / 86400000)

export async function incrementVisit(db: Database, ownerId: string, linkId: string) {
  const day = today()
  await db.batch([
    db
      .insert(navVisit)
      .values({ ownerId, linkId, day, clicks: 1 })
      .onConflictDoUpdate({
        target: [navVisit.ownerId, navVisit.day, navVisit.linkId],
        set: { clicks: sql`${navVisit.clicks}+1` },
      }),
    db
      .delete(navVisit)
      .where(and(eq(navVisit.ownerId, ownerId), lte(navVisit.day, day - visitWindow))),
  ])
}

export function loadSiteScores(db: Database, ownerId: string) {
  const day = today()
  // Integer tenths avoid floating-point differences for tied sites.
  return db
    .select({
      linkId: navVisit.linkId,
      score: sql<number>`sum(${navVisit.clicks} * case when ${navVisit.day} > ${day - 7} then 10 when ${navVisit.day} > ${day - 30} then 5 else 2 end)`,
    })
    .from(navVisit)
    .where(and(eq(navVisit.ownerId, ownerId), gt(navVisit.day, day - visitWindow)))
    .groupBy(navVisit.linkId)
}

export async function setPin(db: Database, ownerId: string, linkId: string, pinned: boolean) {
  if (!pinned) {
    await db.delete(navPin).where(and(eq(navPin.ownerId, ownerId), eq(navPin.linkId, linkId)))
    return true
  }
  // Check capacity and insert in one statement, even when two devices pin at once.
  const result = await db.run(sql`insert or ignore into ${navPin} (owner_id, link_id, pinned_at)
    select ${ownerId}, ${linkId}, ${Date.now()} where (select count(*) from ${navPin} where owner_id=${ownerId}) < ${siteLimit}`)
  if (result.meta.changes) return true
  const [existing] = await db
    .select()
    .from(navPin)
    .where(and(eq(navPin.ownerId, ownerId), eq(navPin.linkId, linkId)))
  return !!existing
}
