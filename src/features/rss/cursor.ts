// 列表按「发布时间（缺失的排最后）→ 入库时间 → id」倒序，游标记录上一页最后一篇在这条顺序里的位置。
// 这里只依赖标准 API，服务端编码、服务端解码，浏览器只把它当作不透明的字符串传递。

type Cursor = { publishedAt: number | null; createdAt: number; id: string }

// 与 Drizzle SQLite integer(mode: 'timestamp') 一致，时间存的是整秒
function seconds(date: Date): number {
  return Math.floor(date.getTime() / 1000)
}

export function encodeCursor(article: {
  publishedAt: Date | null
  createdAt: Date
  id: string
}): string {
  const cursor: Cursor = {
    publishedAt: article.publishedAt ? seconds(article.publishedAt) : null,
    createdAt: seconds(article.createdAt),
    id: article.id,
  }
  return btoa(JSON.stringify(cursor)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

/**
 * 解析客户端传回的游标。格式不对时直接报错：如果悄悄退回第一页，
 * 「加载更多」会一遍遍拿到同一页。
 */
export function decodeCursor(value: string): Cursor {
  let decoded: unknown
  try {
    const base64 = value.replaceAll('-', '+').replaceAll('_', '/')
    decoded = JSON.parse(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)))
  } catch {
    throw new Error('分页位置无效，请刷新页面后重试')
  }
  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('分页位置无效，请刷新页面后重试')
  }
  const { publishedAt, createdAt, id } = decoded as Record<string, unknown>
  if (
    !Number.isSafeInteger(createdAt) ||
    !(publishedAt === null || Number.isSafeInteger(publishedAt)) ||
    typeof id !== 'string' ||
    id.length === 0
  ) {
    throw new Error('分页位置无效，请刷新页面后重试')
  }
  return { publishedAt: publishedAt as number | null, createdAt: createdAt as number, id }
}
