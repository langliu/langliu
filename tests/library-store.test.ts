import assert from 'node:assert/strict'
import { test } from 'node:test'

import { changeLibrary, getLibrary } from '../src/features/books/library.server.ts'
import { chapterContent, readingOrder } from '../src/features/books/model.ts'
import { getBook, getChapter, recentReading } from '../src/features/books/store.server.ts'
import { createDatabase } from './helpers/database.ts'

const NOW = Math.floor(Date.now() / 1000)

type Store = ReturnType<typeof createDatabase>

/**
 * 两个用户、四本书。n1 有两章未分卷和两卷（v1 两章、v2 一章），阅读顺序是 l1 l2 a1 a2 b1；
 * 章节故意乱序插入、sort_order 也和阅读顺序不一致，这样只有按阅读顺序算才能得到正确的位置。
 * n2 四章、n4 三章都未分卷；n3 一章，没人读过。
 */
function setup(): Store {
  const store = createDatabase()
  for (const name of ['a', 'b']) {
    store.query(
      'insert into "user" (id, email, name, email_verified, created_at, updated_at) values (?, ?, ?, 0, ?, ?)',
      `user-${name}`,
      `${name}@example.invalid`,
      name,
      NOW,
      NOW,
    )
  }
  for (const id of ['n1', 'n2', 'n3', 'n4']) {
    store.query(
      'insert into novel (id, name, created_at, updated_at) values (?, ?, ?, ?)',
      id,
      `书 ${id}`,
      NOW,
      NOW,
    )
  }
  addVolume(store, 'v1', 'n1', 0)
  addVolume(store, 'v2', 'n1', 1)
  addChapter(store, 'b1', 'n1', 'v2', 0)
  addChapter(store, 'l2', 'n1', null, 1)
  addChapter(store, 'a1', 'n1', 'v1', 0)
  addChapter(store, 'l1', 'n1', null, 0)
  addChapter(store, 'a2', 'n1', 'v1', 1)
  for (let index = 1; index <= 4; index += 1) {
    addChapter(store, `x${index}`, 'n2', null, index - 1)
  }
  addChapter(store, 'y1', 'n3', null, 0)
  for (let index = 1; index <= 3; index += 1) {
    addChapter(store, `z${index}`, 'n4', null, index - 1)
  }
  return store
}

function addVolume(store: Store, id: string, bookId: string, sortOrder: number) {
  store.query(
    'insert into novel_volume (id, novel_id, name, sort_order) values (?, ?, ?, ?)',
    id,
    bookId,
    `卷 ${id}`,
    sortOrder,
  )
}

function addChapter(
  store: Store,
  id: string,
  bookId: string,
  volumeId: string | null,
  sortOrder: number,
) {
  store.query(
    'insert into novel_chapter (id, novel_id, volume_id, title, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)',
    id,
    bookId,
    volumeId,
    `章 ${id}`,
    sortOrder,
    NOW,
    NOW,
  )
}

function addProgress(
  store: Store,
  userId: string,
  bookId: string,
  chapterId: string,
  scrollRatio: number,
) {
  store.query(
    'insert into novel_reading_progress (user_id, novel_id, chapter_id, scroll_ratio, updated_at) values (?, ?, ?, ?, ?)',
    userId,
    bookId,
    chapterId,
    scrollRatio,
    NOW,
  )
}

function count(store: Store, source: string, ...params: unknown[]): number {
  return Number(store.query(source, ...params)[0]?.n)
}

const collectionsOf = async (db: Store['db'], ownerId: string) =>
  (await getLibrary(db, ownerId)).collections

await test('全书百分比按阅读顺序里的章节位置加章内滚动比例算，只含有进度的书，各算各的', async () => {
  const store = setup()
  const { db } = store
  addProgress(store, 'user-a', 'n1', 'b1', 0.5)
  addProgress(store, 'user-a', 'n2', 'x3', 0.25)
  addProgress(store, 'user-a', 'n4', 'z2', 0)
  addProgress(store, 'user-b', 'n1', 'l1', 0)
  addProgress(store, 'user-b', 'n2', 'x4', 1)
  // 手动标记的“读完”不算阅读进度
  await changeLibrary(db, 'user-a', { type: 'finished', bookId: 'n3', enabled: true })

  // b1 排在 5 章的最后，读到一半：4.5 / 5；x3 是 4 章里的第 3 章，读到 1/4：2.25 / 4；z2 是第 2 章开头：1 / 3
  const mine = await getLibrary(db, 'user-a')
  assert.deepEqual(mine.percent, { n1: 90, n2: 56.25, n4: 33.33 })
  assert.deepEqual(mine.finished, ['n3'])

  const other = await getLibrary(db, 'user-b')
  assert.deepEqual(other, {
    collections: [],
    wanted: [],
    finished: [],
    percent: { n1: 0, n2: 100 },
  })
})

await test('藏书按用户隔离，书和藏书多对多，删藏书不删书', async () => {
  const store = setup()
  const { db } = store
  for (const [owner, name] of [
    ['user-a', '科幻'],
    ['user-a', '推理'],
    ['user-b', '别人的'],
  ] as const) {
    assert.equal(await changeLibrary(db, owner, { type: 'create', name }), true)
  }
  const [sci, mystery] = await collectionsOf(db, 'user-a')
  const [foreign] = await collectionsOf(db, 'user-b')
  // 按创建顺序排
  assert.deepEqual(
    [sci, mystery].map(({ name, bookIds }) => ({ name, bookIds })),
    [
      { name: '科幻', bookIds: [] },
      { name: '推理', bookIds: [] },
    ],
  )

  // 一本书放进两个藏书，一个藏书放两本书；重复加入不会重复
  for (const { id } of [sci, mystery]) {
    assert.equal(
      await changeLibrary(db, 'user-a', { type: 'membership', id, bookId: 'n1', enabled: true }),
      true,
    )
  }
  await changeLibrary(db, 'user-a', { type: 'membership', id: sci.id, bookId: 'n2', enabled: true })
  await changeLibrary(db, 'user-a', { type: 'membership', id: sci.id, bookId: 'n2', enabled: true })
  assert.deepEqual(await collectionsOf(db, 'user-a'), [
    { id: sci.id, name: '科幻', bookIds: ['n1', 'n2'] },
    { id: mystery.id, name: '推理', bookIds: ['n1'] },
  ])
  // 移出只影响这一个藏书
  await changeLibrary(db, 'user-a', {
    type: 'membership',
    id: sci.id,
    bookId: 'n1',
    enabled: false,
  })
  assert.deepEqual(
    (await collectionsOf(db, 'user-a')).map(({ bookIds }) => bookIds),
    [['n2'], ['n1']],
  )

  // 改不到别人的藏书，也放不进不存在的藏书或不存在的书
  assert.equal(
    await changeLibrary(db, 'user-b', { type: 'rename', id: sci.id, name: 'hack' }),
    false,
  )
  assert.equal(await changeLibrary(db, 'user-b', { type: 'delete', id: sci.id }), false)
  assert.equal(
    await changeLibrary(db, 'user-b', {
      type: 'membership',
      id: sci.id,
      bookId: 'n3',
      enabled: true,
    }),
    false,
  )
  assert.equal(
    await changeLibrary(db, 'user-a', {
      type: 'membership',
      id: sci.id,
      bookId: 'missing',
      enabled: true,
    }),
    false,
  )
  assert.equal(
    await changeLibrary(db, 'user-a', {
      type: 'membership',
      id: 'missing',
      bookId: 'n3',
      enabled: true,
    }),
    false,
  )
  assert.equal(
    await changeLibrary(db, 'user-a', { type: 'rename', id: 'missing', name: 'x' }),
    false,
  )
  assert.equal(await changeLibrary(db, 'user-a', { type: 'delete', id: 'missing' }), false)
  assert.deepEqual(await collectionsOf(db, 'user-a'), [
    { id: sci.id, name: '科幻', bookIds: ['n2'] },
    { id: mystery.id, name: '推理', bookIds: ['n1'] },
  ])
  assert.deepEqual(await collectionsOf(db, 'user-b'), [
    { id: foreign.id, name: '别人的', bookIds: [] },
  ])

  // 改名只改自己的；删藏书只去掉归属关系，书都还在
  assert.equal(
    await changeLibrary(db, 'user-a', { type: 'rename', id: sci.id, name: '奇幻' }),
    true,
  )
  assert.equal(await changeLibrary(db, 'user-a', { type: 'delete', id: sci.id }), true)
  assert.deepEqual(await collectionsOf(db, 'user-a'), [
    { id: mystery.id, name: '推理', bookIds: ['n1'] },
  ])
  assert.equal(count(store, 'select count(*) as n from novel'), 4)
  assert.equal(count(store, 'select count(*) as n from novel_collection_book'), 1)
  assert.deepEqual(await collectionsOf(db, 'user-b'), [
    { id: foreign.id, name: '别人的', bookIds: [] },
  ])
})

await test('欲读和读完互斥、按用户隔离，取消时只去掉传入的那一种', async () => {
  const store = setup()
  const { db } = store

  await changeLibrary(db, 'user-a', { type: 'wanted', bookId: 'n1', enabled: true })
  await changeLibrary(db, 'user-a', { type: 'finished', bookId: 'n2', enabled: true })
  // 读完会把书从欲读里移出；加入欲读会取消读完
  await changeLibrary(db, 'user-a', { type: 'finished', bookId: 'n1', enabled: true })
  await changeLibrary(db, 'user-a', { type: 'wanted', bookId: 'n2', enabled: true })
  const mine = await getLibrary(db, 'user-a')
  assert.deepEqual(mine.wanted, ['n2'])
  assert.deepEqual(mine.finished, ['n1'])
  assert.equal(count(store, 'select count(*) as n from novel_reading_state'), 2)

  // 取消欲读不会把“读完”一起取消；取消不存在的书返回 false
  assert.equal(
    await changeLibrary(db, 'user-a', { type: 'wanted', bookId: 'missing', enabled: false }),
    false,
  )
  await changeLibrary(db, 'user-a', { type: 'wanted', bookId: 'n1', enabled: false })
  assert.deepEqual((await getLibrary(db, 'user-a')).finished, ['n1'])
  await changeLibrary(db, 'user-a', { type: 'finished', bookId: 'n1', enabled: false })
  // 再取消一次也无妨
  assert.equal(
    await changeLibrary(db, 'user-a', { type: 'finished', bookId: 'n1', enabled: false }),
    true,
  )
  assert.deepEqual((await getLibrary(db, 'user-a')).finished, [])

  // 另一个人标记同一本书互不影响
  await changeLibrary(db, 'user-b', { type: 'finished', bookId: 'n2', enabled: true })
  assert.deepEqual(await getLibrary(db, 'user-b'), {
    collections: [],
    wanted: [],
    finished: ['n2'],
    percent: {},
  })
  const after = await getLibrary(db, 'user-a')
  assert.deepEqual(after.wanted, ['n2'])
  assert.deepEqual(after.finished, [])
})

await test('删掉一本书后，它在藏书和欲读/读完里的记录一并清掉', async () => {
  const store = setup()
  await changeLibrary(store.db, 'user-a', { type: 'create', name: '科幻' })
  const [{ id }] = await collectionsOf(store.db, 'user-a')
  await changeLibrary(store.db, 'user-a', { type: 'membership', id, bookId: 'n1', enabled: true })
  await changeLibrary(store.db, 'user-a', { type: 'wanted', bookId: 'n1', enabled: true })

  store.query('delete from novel where id = ?', 'n1')
  assert.deepEqual(await getLibrary(store.db, 'user-a'), {
    collections: [{ id, name: '科幻', bookIds: [] }],
    wanted: [],
    finished: [],
    percent: {},
  })
})

await test('复用图书目录定位首尾和跨卷章节，正文仍按图书隔离', async () => {
  const store = setup()
  addVolume(store, 'empty', 'n1', -1)
  addProgress(store, 'user-a', 'n1', 'a2', 0.5)
  const detail = await getBook(store.db, 'n1', 'user-a')
  assert.ok(detail)
  assert.deepEqual(detail.volumes[0].chapters, [])
  assert.equal(detail.readingProgress?.chapterIndex, 4)
  const ids = ['l1', 'l2', 'a1', 'a2', 'b1']
  assert.deepEqual(
    readingOrder(detail).map(({ id, index }) => [id, index]),
    ids.map((id, i) => [id, i + 1]),
  )
  for (const [i, id] of ids.entries()) {
    const body = await getChapter(store.db, 'n1', id)
    assert.ok(body)
    assert.deepEqual(chapterContent(detail, body), {
      bookId: 'n1',
      bookName: '书 n1',
      chapter: body,
      index: i + 1,
      prevId: ids[i - 1] ?? null,
      nextId: ids[i + 1] ?? null,
    })
  }
  assert.equal(await getChapter(store.db, 'n1', 'x1'), null)
  const other = await getChapter(store.db, 'n2', 'x1')
  assert.ok(other)
  assert.equal(chapterContent(detail, other), null)
})

await test('工作台只返回本人最近的两本书，同秒按书架顺序排列，过滤跨书进度', async () => {
  const store = setup()
  addProgress(store, 'user-a', 'n1', 'a1', 0.2)
  addProgress(store, 'user-a', 'n2', 'x1', 0.3)
  addProgress(store, 'user-a', 'n3', 'x2', 0.4)
  addProgress(store, 'user-a', 'n4', 'z1', 1.2)
  addProgress(store, 'user-b', 'n3', 'y1', 0)
  store.query(
    "update novel_reading_progress set updated_at=updated_at+1 where novel_id in ('n3','n4')",
  )
  const rows = await recentReading(store.db, 'user-a')
  assert.deepEqual(
    rows.map((row) => [row.id, row.chapterId, row.scrollRatio]),
    [
      ['n4', 'z1', 1],
      ['n1', 'a1', 0.2],
    ],
  )
  assert.deepEqual(
    (await recentReading(store.db, 'user-b')).map((row) => row.id),
    ['n3'],
  )
})

await test('从书库弹窗新建藏书时自动加入当前图书，图书失效时不创建空书单', async () => {
  const { db } = setup()
  assert.equal(
    await changeLibrary(db, 'user-a', { type: 'create', name: '诗歌', bookId: 'n1' }),
    true,
  )
  assert.equal(
    await changeLibrary(db, 'user-a', { type: 'create', name: '无效', bookId: 'missing' }),
    false,
  )
  assert.deepEqual(
    (await collectionsOf(db, 'user-a')).map(({ name, bookIds }) => ({ name, bookIds })),
    [{ name: '诗歌', bookIds: ['n1'] }],
  )
  assert.deepEqual(await collectionsOf(db, 'user-b'), [])
})
