import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { RssFeedCounts } from '../src/features/rss/model.ts'
import {
  loadReaderPage,
  markScopeRead,
  removeFeed,
  setArticleState,
} from '../src/features/rss/store.server.ts'
import { createDatabase } from './helpers/database.ts'

const NOW = Math.floor(Date.now() / 1000)

type Store = ReturnType<typeof createDatabase>

/** 两个用户各有一个订阅源：feed-a 下有 a-1、a-2，feed-b 下有 b-1。 */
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
    store.query(
      "insert into rss_feed (id, owner_id, title, url, site_url, description, created_at) values (?, ?, ?, ?, '', '', ?)",
      `feed-${name}`,
      `user-${name}`,
      `${name} 的订阅`,
      `https://${name}.example/rss`,
      NOW,
    )
  }
  addArticle(store, 'a-1', 'feed-a')
  addArticle(store, 'a-2', 'feed-a')
  addArticle(store, 'b-1', 'feed-b')
  return store
}

function addArticle(store: Store, id: string, feedId: string, publishedAt: number | null = NOW) {
  store.query(
    "insert into rss_article (id, feed_id, guid, title, url, summary, published_at, created_at) values (?, ?, ?, ?, '', '', ?, ?)",
    id,
    feedId,
    `guid-${id}`,
    `文章 ${id}`,
    publishedAt,
    NOW,
  )
}

function count(store: Store, source: string, ...params: unknown[]): number {
  return Number(store.query(source, ...params)[0]?.n)
}

const articlesOf = (store: Store, feedId: string) =>
  count(store, 'select count(*) as n from rss_article where feed_id = ?', feedId)
const unreadOf = (store: Store, feedId: string) =>
  count(
    store,
    'select count(*) as n from rss_article where feed_id = ? and read_at is null',
    feedId,
  )
const feedsLeft = (store: Store, feedId: string) =>
  count(store, 'select count(*) as n from rss_feed where id = ?', feedId)

const stateCounts = (feeds: RssFeedCounts[]) =>
  feeds.map(({ id, unreadCount, starredCount }) => ({ id, unreadCount, starredCount }))

const pageCounts = (feeds: Awaited<ReturnType<typeof loadReaderPage>>['feeds']) =>
  feeds.map(({ id, articleCount, unreadCount, starredCount }) => ({
    id,
    articleCount,
    unreadCount,
    starredCount,
  }))

await test('删除订阅源前先校验归属，删不到别人的订阅源和文章', async () => {
  const store = setup()

  await assert.rejects(removeFeed(store.db, 'user-a', 'feed-b'), /订阅源不存在/)
  assert.equal(articlesOf(store, 'feed-b'), 1)
  assert.equal(feedsLeft(store, 'feed-b'), 1)

  await removeFeed(store.db, 'user-a', 'feed-a')
  assert.equal(articlesOf(store, 'feed-a'), 0)
  assert.equal(feedsLeft(store, 'feed-a'), 0)
  assert.equal(articlesOf(store, 'feed-b'), 1)
  assert.equal(feedsLeft(store, 'feed-b'), 1)
})

await test('修改已读、收藏只作用于自己的文章，并带回各订阅源的最新计数', async () => {
  const store = setup()

  await assert.rejects(setArticleState(store.db, 'user-a', { id: 'b-1', read: true }), /文章不存在/)
  assert.equal(unreadOf(store, 'feed-b'), 1)

  const read = await setArticleState(store.db, 'user-b', { id: 'b-1', read: true })
  assert.ok(read.readAt instanceof Date)
  const undone = await setArticleState(store.db, 'user-b', { id: 'b-1', read: false })
  assert.equal(undone.readAt, null)
  // 改回未读再恢复时，沿用第一次阅读的时间
  const again = await setArticleState(store.db, 'user-b', { id: 'b-1', read: true })
  assert.equal(again.readAt?.getTime(), read.readAt?.getTime())

  const starred = await setArticleState(store.db, 'user-b', { id: 'b-1', starred: true })
  assert.ok(starred.starredAt instanceof Date)
  assert.deepEqual(stateCounts(starred.feeds), [{ id: 'feed-b', unreadCount: 0, starredCount: 1 }])
})

await test('全部标记已读只改范围内的未读文章，并且只改自己的', async () => {
  const store = setup()

  await assert.rejects(markScopeRead(store.db, 'user-a', 'feed-b'), /订阅源不存在/)

  const all = await markScopeRead(store.db, 'user-a')
  assert.equal(all.updated, 2)
  assert.equal(unreadOf(store, 'feed-a'), 0)
  assert.equal(unreadOf(store, 'feed-b'), 1)

  const again = await markScopeRead(store.db, 'user-a', 'feed-a')
  assert.equal(again.updated, 0)
})

await test('列表按视图筛选，订阅源计数跟着已读、收藏变化，看不到别人的文章', async () => {
  const store = setup()
  await setArticleState(store.db, 'user-a', { id: 'a-1', read: true, starred: true })

  const all = await loadReaderPage(store.db, 'user-a', { view: 'all' })
  assert.deepEqual(
    all.articles.map((article) => article.id),
    ['a-2', 'a-1'],
  )
  assert.deepEqual(pageCounts(all.feeds), [
    { id: 'feed-a', articleCount: 2, unreadCount: 1, starredCount: 1 },
  ])

  const unreadPage = await loadReaderPage(store.db, 'user-a', { view: 'unread' })
  assert.deepEqual(
    unreadPage.articles.map((article) => article.id),
    ['a-2'],
  )
  const starredPage = await loadReaderPage(store.db, 'user-a', { view: 'starred' })
  assert.deepEqual(
    starredPage.articles.map((article) => article.id),
    ['a-1'],
  )

  // 另一个用户只看到自己的订阅源和文章；指定别人的订阅源也取不到文章
  const other = await loadReaderPage(store.db, 'user-b', { view: 'all' })
  assert.deepEqual(
    other.articles.map((article) => article.id),
    ['b-1'],
  )
  assert.deepEqual(pageCounts(other.feeds), [
    { id: 'feed-b', articleCount: 1, unreadCount: 1, starredCount: 0 },
  ])
  const foreign = await loadReaderPage(store.db, 'user-a', { feedId: 'feed-b', view: 'all' })
  assert.deepEqual(foreign.articles, [])
})

await test('列表按游标翻页不重不漏，按发布时间从新到旧，没有发布时间的排在最后', async () => {
  const store = setup()
  const expected: string[] = []
  for (let index = 0; index < 205; index += 1) {
    const id = `a-${String(index).padStart(3, '0')}`
    // 每隔 7 篇有一篇没有发布时间
    addArticle(store, id, 'feed-a', index % 7 === 0 ? null : NOW - index)
    expected.push(id)
  }

  const seen: string[] = []
  const sizes: number[] = []
  let cursor: string | null | undefined
  do {
    const page = await loadReaderPage(store.db, 'user-a', { view: 'all' }, cursor)
    assert.equal(page.feeds.length, cursor ? 0 : 1)
    sizes.push(page.articles.length)
    for (const article of page.articles) seen.push(article.id)
    cursor = page.nextCursor
  } while (cursor)

  assert.deepEqual(sizes, [100, 100, 7])
  assert.deepEqual([...seen].sort(), [...expected, 'a-1', 'a-2'].sort())
  // 没有发布时间的记为 -1，整列从大到小即说明顺序正确
  const stamps = seen.map((id) => {
    const { published_at } = store.query('select published_at from rss_article where id = ?', id)[0]
    return published_at === null ? -1 : Number(published_at)
  })
  assert.deepEqual(
    stamps,
    [...stamps].sort((left, right) => right - left),
  )
})

await test('空订阅源在首页和状态更新后的未读数均为零', async () => {
  const store = setup()
  store.query(
    "insert into rss_feed(id,owner_id,title,url,created_at) values('empty','user-a','空','https://empty.example',1)",
  )
  const page = await loadReaderPage(store.db, 'user-a', { view: 'all' })
  assert.deepEqual(
    pageCounts(page.feeds).find((feed) => feed.id === 'empty'),
    {
      id: 'empty',
      articleCount: 0,
      unreadCount: 0,
      starredCount: 0,
    },
  )
  const state = await setArticleState(store.db, 'user-a', { id: 'a-1', read: true })
  assert.equal(state.feeds.find((feed) => feed.id === 'empty')?.unreadCount, 0)
})
