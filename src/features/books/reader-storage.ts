/**
 * 阅读器本地设置的存储键，以及它们在 cookie 里的镜像。
 *
 * localStorage 才是真正的数据源，但 SSR 时服务端读不到它，只能读 cookie。
 * 两边存的是同一份原始字符串，这样服务端渲染和水合用到的值一致，刷新时主题、字号不会先显示默认值再切换。
 * 键名沿用旧的 novel 前缀：已经存在读者的 localStorage 和 cookie 里，改名会丢掉他们的设置。
 */

export const FONT_KEY = 'novel:font-size'
export const PREFS_KEY = 'novel:reader-prefs'
export const READER_STORAGE_EVENT = 'novel:reader-storage'

// cookie 名不能带冒号，所以镜像时换成短横线
const COOKIE_NAMES = {
  [FONT_KEY]: 'novel-font-size',
  [PREFS_KEY]: 'novel-reader-prefs',
} as const

const COOKIE_MAX_AGE = 31536000
// 正常的设置 JSON 只有一两百字符；超长的直接当作没有，避免把整段请求头拿去解析
const MAX_COOKIE_VALUE_LENGTH = 2000

/** 服务端从 cookie 镜像里读到的阅读设置，用于首屏渲染与水合。 */
export type ReaderSnapshot = {
  font: string | null
  prefs: string | null
}

function decodeCookieValue(raw: string | undefined): string | null {
  if (!raw || raw.length > MAX_COOKIE_VALUE_LENGTH) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

/** 从请求的 Cookie 头里解析出阅读设置快照，读不到或值损坏时为 null。 */
export function readReaderSnapshot(cookieHeader: string | null | undefined): ReaderSnapshot {
  const cookies = new Map<string, string>()
  for (const part of cookieHeader?.split(';') ?? []) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    const name = part.slice(0, eq).trim()
    if (name) cookies.set(name, part.slice(eq + 1).trim())
  }
  return {
    font: decodeCookieValue(cookies.get(COOKIE_NAMES[FONT_KEY])),
    prefs: decodeCookieValue(cookies.get(COOKIE_NAMES[PREFS_KEY])),
  }
}

/**
 * 生成可直接写入 document.cookie 的字符串；value 为 null 表示删除。
 * 不是需要镜像的键时返回 null。
 */
export function readerCookie(key: string, value: string | null): string | null {
  const name = (COOKIE_NAMES as Record<string, string>)[key]
  if (!name) return null
  if (value === null) return `${name}=; Path=/; SameSite=Lax; Max-Age=0`
  return `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`
}
