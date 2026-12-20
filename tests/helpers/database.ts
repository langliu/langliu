import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

import { drizzle, type AnyD1Database } from 'drizzle-orm/d1'

import type { Database } from '../../src/lib/db.server.ts'

type Row = Record<string, unknown>

interface Result {
  success: boolean
  results: unknown[]
  meta: { changes: number }
}

/** D1 预处理语句的最小实现：可以绑定参数，取回全部结果或改动的行数。 */
interface Pending {
  bind: (...values: unknown[]) => Pending
  /** 按列名取回 `{ success, results, meta }`，批量执行时用的也是这个形状 */
  all: () => Promise<Result>
  /** 按位置取回，直接返回行数组 */
  raw: () => Promise<unknown[][]>
  run: () => Promise<Result>
}

function statement(sqlite: DatabaseSync, source: string, params: unknown[] = []): Pending {
  const changes = () => Number(sqlite.prepare('select changes() as n').get()?.n ?? 0)
  // 按位置取结果时同名列不会互相覆盖；按列名取时只留最后一个，和真实的 D1 一样
  const select = (positional: boolean) => {
    const prepared = sqlite.prepare(source)
    if (positional) prepared.setReturnArrays(true)
    return prepared.all(...(params as SQLInputValue[]))
  }
  return {
    bind: (...values) => statement(sqlite, source, values),
    all: async () => ({
      success: true,
      results: select(false).map((row) => ({ ...row })),
      meta: { changes: changes() },
    }),
    raw: async () => select(true) as unknown as unknown[][],
    run: async () => {
      sqlite.prepare(source).run(...(params as SQLInputValue[]))
      return { success: true, results: [], meta: { changes: changes() } }
    },
  }
}

/** 把 node:sqlite 包成 D1 的样子。Drizzle 只用到 prepare 和 batch。 */
function toD1(sqlite: DatabaseSync): AnyD1Database {
  const client = {
    prepare: (source: string) => statement(sqlite, source),
    batch: async (pending: Pending[]) => {
      // D1 的 batch 是一个事务，要么全部成功，要么全部回滚
      sqlite.exec('begin')
      try {
        const results: Result[] = []
        for (const item of pending) results.push(await item.all())
        sqlite.exec('commit')
        return results
      } catch (error) {
        sqlite.exec('rollback')
        throw error
      }
    },
  }
  return client as unknown as AnyD1Database
}

const migrations = new URL('../../db/migrations/', import.meta.url)
const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', migrations), 'utf8')) as {
  entries: { tag: string }[]
}

/**
 * 按全部迁移建好表的内存数据库，包成应用里用的 D1 句柄，
 * 这样可以直接调用依赖 D1 的 store 函数，不连本地或线上的数据。
 */
export function createDatabase(): {
  /** 交给 store 函数使用的句柄 */
  db: Database
  /** 直接执行 SQL 取回结果，用来准备数据和核对结果 */
  query: (source: string, ...params: unknown[]) => Row[]
} {
  const sqlite = new DatabaseSync(':memory:')
  for (const { tag } of journal.entries) {
    for (const piece of readFileSync(new URL(`${tag}.sql`, migrations), 'utf8').split(
      '--> statement-breakpoint',
    )) {
      if (piece.trim()) sqlite.exec(piece)
    }
  }
  // 要有两个用户才能验证「改不到别人的数据」；这个触发器只用来拦住第二个注册
  sqlite.exec('drop trigger user_first_only')
  return {
    db: drizzle(toD1(sqlite)) as unknown as Database,
    query: (source, ...params) =>
      sqlite
        .prepare(source)
        .all(...(params as SQLInputValue[]))
        .map((row) => ({ ...row })),
  }
}
