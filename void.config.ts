import { defineConfig } from 'void/config'

// 原 wrangler.jsonc 的配置迁移到这里：
// - D1 沿用线上同一个库（database_id 不变），迁移目录按 Void 约定为 db/migrations/
// - Worker 名与 D1 沿用原 wrangler.jsonc；环境变量改由 src/env.ts + .env（本地）+ void secret put（生产）管理
export default defineConfig({
  worker: {
    compatibility_date: '2026-12-16',
    compatibility_flags: ['nodejs_compat'],
  },
  cloudflare: {
    name: 'nav',
    placement: { region: 'aws:us-west-1' },
    // 只通过自定义域名访问，不开放 workers.dev 和版本预览地址。
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: 'console.liulang.si', custom_domain: true }],
    d1_databases: [
      {
        binding: 'DB',
        database_name: 'nav',
        database_id: '9a8476e4-417e-41e3-9125-e0bae72f27c6',
        migrations_dir: './db/migrations',
      },
    ],
    // 封面、插图、任务图片和 AI 生图共用的 R2 桶。
    r2_buckets: [{ binding: 'COVERS', bucket_name: 'nav-covers' }],
    // AI 生图的缩略图由 Images 绑定生成；本地开发走离线模拟器，不计费。
    images: { binding: 'IMAGES' },
  },
})
