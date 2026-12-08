import { defineScheduled } from 'void'

// Void 部署打包 crons/ 时走独立 Vite 入口，不启用 tsconfig paths，需使用相对路径
import { createDb } from '../src/lib/db'
import { syncAllRssFeeds } from '../src/lib/rss.server'

// Cloudflare Cron 使用 UTC：UTC 22:00 = 北京时间（UTC+8）次日 06:00
export const cron = '0 22 * * *'

export default defineScheduled(async (_controller, env) => {
  const db = createDb(env.DB)
  const result = await syncAllRssFeeds(db, (feed, error) => {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[cron:rss-sync] failed feed=${feed.id} url=${feed.url}: ${message}`)
  })
  console.info(
    `[cron:rss-sync] synced ${result.total - result.failed}/${result.total} feeds, imported ${result.imported} articles`,
  )
})
