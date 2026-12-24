import { eq } from 'drizzle-orm'
import { env } from 'void/env'

import { appSetting } from '../../db/schema/settings'
import type { Database } from './db.server'

/** 数据库 app_setting 里维护的第三方服务 Key（设置页读写，生图等服务消费） */
export const apiKeySettingKeys = [
  'ark_api_key',
  'bailian_api_key',
  'openrouter_api_key',
  'apimart_api_key',
] as const

export type ApiKeySettingKey = (typeof apiKeySettingKeys)[number]

/** 环境变量兜底（设置页的值优先） */
const envFallback: Partial<Record<ApiKeySettingKey, string | undefined>> = {
  ark_api_key: env.ARK_API_KEY,
  bailian_api_key: env.BAILIAN_API_KEY,
}

/** 生图等服务读取的有效 Key：OpenRouter 和 APIMart 仅读数据库，方舟和百炼可回退到环境变量 */
export async function resolveApiKeys(db: Database) {
  const rows = await db.select().from(appSetting)
  const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]))
  const keys = {} as Record<ApiKeySettingKey, string | null>
  for (const key of apiKeySettingKeys) {
    keys[key] = stored[key] || envFallback[key] || null
  }
  return keys
}

/** 保存或清除（value 为空串表示清除）一项设置 */
export async function setApiKey(db: Database, key: ApiKeySettingKey, value: string) {
  if (value) {
    await db
      .insert(appSetting)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: appSetting.key, set: { value, updatedAt: new Date() } })
  } else {
    await db.delete(appSetting).where(eq(appSetting.key, key))
  }
}
