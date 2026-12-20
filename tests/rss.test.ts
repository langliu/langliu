import assert from 'node:assert/strict'
import { test } from 'node:test'

import { decodeCursor, encodeCursor } from '../src/features/rss/cursor.ts'
import {
  countIndex,
  parseView,
  scopeKey,
  type RssArticleSummary,
} from '../src/features/rss/model.ts'
import { markedRead, matchesView, scopeCounts, searchArticles } from '../src/features/rss/view.ts'

const invalid = /分页位置无效/

function article(id: string, overrides: Partial<RssArticleSummary> = {}): RssArticleSummary {
  return {
    id,
    feedId: 'feed-1',
    feedTitle: '阮一峰的网络日志',
    title: `标题 ${id}`,
    url: `https://example.com/${id}`,
    summary: `摘要 ${id}`,
    publishedAt: null,
    readAt: null,
    starredAt: null,
    ...overrides,
  }
}

await test('分页游标能原样往返，且是可以直接放进地址栏的字符串', () => {
  const cursor = encodeCursor({
    publishedAt: new Date('2026-12-04T01:02:03.999Z'),
    createdAt: new Date('2026-12-04T05:06:07.123Z'),
    id: 'a+b/c==',
  })
  assert.doesNotMatch(cursor, /[+/=]/)
  assert.deepEqual(decodeCursor(cursor), {
    publishedAt: Date.UTC(2026, 11, 4, 1, 2, 3) / 1000,
    createdAt: Date.UTC(2026, 11, 4, 5, 6, 7) / 1000,
    id: 'a+b/c==',
  })
})

await test('没有发布时间的文章，游标里保留为空，排序时才会排到最后', () => {
  const cursor = encodeCursor({ publishedAt: null, createdAt: new Date(0), id: 'x' })
  assert.equal(decodeCursor(cursor).publishedAt, null)
})

await test('游标被篡改或格式不对时报错，而不是悄悄退回第一页', () => {
  assert.throws(() => decodeCursor(''), invalid)
  assert.throws(() => decodeCursor('!!!not-base64!!!'), invalid)
  assert.throws(() => decodeCursor(btoa('hello')), invalid)
  assert.throws(() => decodeCursor(btoa('[1,2,3]')), invalid)
  assert.throws(() => decodeCursor(btoa('{"createdAt":1}')), invalid)
  assert.throws(() => decodeCursor(btoa('{"publishedAt":null,"createdAt":1.5,"id":"a"}')), invalid)
  assert.throws(() => decodeCursor(btoa('{"publishedAt":"1","createdAt":1,"id":"a"}')), invalid)
  assert.throws(() => decodeCursor(btoa('{"publishedAt":null,"createdAt":1,"id":""}')), invalid)
})

await test('未读和收藏视图只留对应的文章，正在读的那篇始终留在列表里', () => {
  const unread = article('unread')
  const read = article('read', { readAt: new Date(0) })
  const starred = article('starred', { readAt: new Date(0), starredAt: new Date(0) })
  const all = [unread, read, starred]

  assert.deepEqual(
    all.filter((item) => matchesView(item, 'all')),
    all,
  )
  assert.deepEqual(
    all.filter((item) => matchesView(item, 'unread')),
    [unread],
  )
  assert.deepEqual(
    all.filter((item) => matchesView(item, 'starred')),
    [starred],
  )

  // 「未读」视图里读完一篇后它本该消失，但正在读的这篇要留着，上下篇才不会跳
  assert.deepEqual(
    all.filter((item) => matchesView(item, 'unread', read.id)),
    [unread, read],
  )
  assert.deepEqual(
    all.filter((item) => matchesView(item, 'starred', unread.id)),
    [unread, starred],
  )
})

await test('订阅源计数按范围汇总：未选订阅源算全部，选了只算它自己', () => {
  const feeds = [
    { id: 'a', title: 'A', articleCount: 10, unreadCount: 3, starredCount: 1 },
    { id: 'b', title: 'B', articleCount: 5, unreadCount: 0, starredCount: 2 },
  ]
  assert.deepEqual(scopeCounts(feeds), { total: 15, unread: 3, starred: 3 })
  assert.deepEqual(scopeCounts(feeds, 'b'), { total: 5, unread: 0, starred: 2 })
  assert.deepEqual(scopeCounts(feeds, 'missing'), { total: 0, unread: 0, starred: 0 })
  assert.deepEqual(scopeCounts([]), { total: 0, unread: 0, starred: 0 })
})

await test('搜索匹配标题、摘要和订阅源名称，忽略大小写；空关键词原样返回', () => {
  const list = [
    article('1', { title: 'React 19 发布', summary: '新的编译器', feedTitle: 'Frontend' }),
    article('2', { title: '周刊', summary: '本周 React 相关动态', feedTitle: '科技爱好者周刊' }),
    article('3', { title: ' Newsletter ', summary: 'x', feedTitle: 'Tech' }),
  ]
  assert.equal(searchArticles(list, ''), list)
  assert.deepEqual(
    searchArticles(list, 'react').map((item) => item.id),
    ['1', '2'],
  )
  assert.deepEqual(
    searchArticles(list, 'frontend').map((item) => item.id),
    ['1'],
  )
  assert.deepEqual(
    searchArticles(list, 'newsletter').map((item) => item.id),
    ['3'],
  )
  assert.deepEqual(searchArticles(list, '没有这个词'), [])
})

await test('地址栏里的 view 只接受三个已知值，范围键能区分不同订阅源和视图', () => {
  assert.equal(parseView('unread'), 'unread')
  assert.equal(parseView('starred'), 'starred')
  assert.equal(parseView('all'), 'all')
  assert.equal(parseView('read'), undefined)
  assert.equal(parseView(undefined), undefined)
  assert.equal(parseView(['unread']), undefined)

  const keys = [
    scopeKey({ view: 'all' }),
    scopeKey({ view: 'unread' }),
    scopeKey({ feedId: 'a', view: 'all' }),
  ]
  assert.equal(new Set(keys).size, keys.length)
})

await test('全部标记已读后，范围内的文章都记为已读，保留原来的阅读时间和收藏状态', () => {
  const readAt = new Date('2026-12-01T00:00:00Z')
  const starredAt = new Date('2026-12-02T00:00:00Z')
  const stamp = new Date('2026-12-20T00:00:00Z')
  const articles = [
    article('read', { readAt }),
    article('starred-unread', { starredAt }),
    article('other-feed', { feedId: 'feed-2' }),
  ]

  assert.deepEqual(
    [...markedRead(articles, 'feed-1', stamp)],
    [
      ['read', { readAt, starredAt: null }],
      ['starred-unread', { readAt: stamp, starredAt }],
    ],
  )
  assert.equal(markedRead(articles, undefined, stamp).size, 3)
})

await test('订阅源计数按 id 建索引，后出现的覆盖先出现的', () => {
  const index = countIndex([
    { id: 'a', unreadCount: 1, starredCount: 0 },
    { id: 'b', unreadCount: 2, starredCount: 0 },
    { id: 'a', unreadCount: 0, starredCount: 1 },
  ])
  assert.deepEqual(
    [...index],
    [
      ['a', { id: 'a', unreadCount: 0, starredCount: 1 }],
      ['b', { id: 'b', unreadCount: 2, starredCount: 0 }],
    ],
  )
})
