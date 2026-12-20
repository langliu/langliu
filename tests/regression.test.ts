import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

import { readZip } from '../src/features/novels/import/zip.ts'
import { parseFeed } from '../src/features/rss/parse.server.ts'

function migration(file: string) {
  return readFileSync(new URL(`../db/migrations/${file}`, import.meta.url), 'utf8')
}

await test('即使两个请求都通过初始化检查，数据库也只允许创建首个账号', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(migration('0001_init.sql'))
  db.exec(migration('20261220071426_triggers.sql'))
  const insert =
    db.prepare(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES (?, 'test', ?, 0, 1, 1)`)
  insert.run('a', 'a@example.com')
  assert.throws(() => insert.run('b', 'b@example.com'), /Registration is closed/)
  db.exec("UPDATE user SET name = 'owner' WHERE id = 'a'")
  assert.equal(db.prepare('SELECT name FROM user').get()?.name, 'owner')
})

await test('RSS 保留摘要，并优先使用 content:encoded 作为全文', () => {
  const feed = parseFeed(`<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
    <title>测试</title><item><title>文章</title><link>https://example.org/post</link>
    <description>摘要</description><content:encoded><![CDATA[<p>完整正文</p>]]></content:encoded>
    </item></channel></rss>`)
  assert.equal(feed.articles[0]?.summary, '摘要')
  assert.equal(feed.articles[0]?.content, '<p>完整正文</p>')
})

await test('EPUB 导入拒绝只有文件头、没有目录的损坏压缩包', () => {
  const bytes = new Uint8Array(32)
  bytes.set([0x50, 0x4b, 0x03, 0x04])
  assert.throws(() => readZip(bytes.buffer), /不是有效的 EPUB/)
})
