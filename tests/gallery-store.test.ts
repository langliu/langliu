import assert from 'node:assert/strict'
import { test } from 'node:test'

import { countGallery, loadGallery, loadReuseImage } from '../src/features/image/gallery.server.ts'
import { createDatabase } from './helpers/database.ts'

await test('生图工作室只加载本账号可见的复用记录，计数上限与历史页一致', async () => {
  const { db, query } = createDatabase()
  for (const id of ['a', 'b']) {
    query(
      'insert into "user" (id,email,name,email_verified,created_at,updated_at) values (?,?,?,0,1,1)',
      id,
      id + '@example.invalid',
      id,
    )
  }
  assert.equal(await countGallery(db, 'a'), 0)
  query(`with recursive x(i) as (values(1) union all select i+1 from x where i<201)
    insert into generated_image(id,owner_id,prompt,size,model,created_at)
    select 'img-'||i,'a','prompt','2K','model',i from x`)
  const gallery = await loadGallery(db, 'a')
  assert.equal(gallery.length, 200)
  assert.equal(await countGallery(db, 'a'), 200)
  assert.deepEqual(await loadReuseImage(db, 'a', 'img-201'), gallery[0])
  assert.equal(await loadReuseImage(db, 'a', 'img-1'), null)
  assert.equal(await loadReuseImage(db, 'b', 'img-201'), null)
})
