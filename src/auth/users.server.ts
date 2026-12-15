import { user } from '@schema'
import { asc } from 'drizzle-orm'

import { getDb } from '~/lib/db.server'

/** 首个注册账号是工作台管理员。同一秒注册时按 ID 保持稳定顺序。 */
export async function firstUserId(db = getDb()) {
  const [first] = await db
    .select({ id: user.id })
    .from(user)
    .orderBy(asc(user.createdAt), asc(user.id))
    .limit(1)
  return first?.id
}
