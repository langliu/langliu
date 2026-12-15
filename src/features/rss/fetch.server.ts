import { decodeFeedXml, parseFeed, type ParsedFeed } from './parse.server'

const FEED_FETCH_TIMEOUT_MS = 15_000
const FEED_MAX_BYTES = 2 * 1024 * 1024
const FEED_MAX_REDIRECTS = 5

class FeedSizeError extends Error {}

function isBlockedIpv4(a: number, b: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  )
}

function isBlockedHostname(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/\.$/, '')
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }

  // IPv6（WHATWG URL 会用方括号包裹，且把 IPv4 映射地址规范化为 ::ffff:xxxx:xxxx）
  if (host.startsWith('[') && host.endsWith(']')) {
    const ip = host.slice(1, -1)
    if (ip === '::' || ip === '::1') return true
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip)
    if (mapped) {
      const hi = Number.parseInt(mapped[1], 16)
      return isBlockedIpv4(hi >> 8, hi & 0xff)
    }
    const first = Number.parseInt(ip.split(':')[0] || '0', 16)
    // fc00::/7（唯一本地地址）或 fe80::/10（链路本地）或 ff00::/8（组播）
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00
  }

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const octets = ipv4.slice(1).map(Number)
    if (octets.some((n) => n > 255)) return true
    return isBlockedIpv4(octets[0], octets[1])
  }

  return false
}

function parseFeedUrl(url: string, base?: URL): URL {
  let parsed: URL
  try {
    parsed = base ? new URL(url, base) : new URL(url)
  } catch {
    throw new Error('订阅地址格式不正确')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('订阅地址需要是 http(s) 链接')
  }
  if (parsed.username || parsed.password) {
    throw new Error('订阅地址不允许包含账号密码')
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('不支持订阅本地或内网地址')
  }
  return parsed
}

async function readResponseWithinLimit(response: Response, limit: number): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel()
    throw new FeedSizeError('订阅源内容超过 2MB，暂不支持')
  }
  if (!response.body) {
    return new ArrayBuffer(0)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new FeedSizeError('订阅源内容超过 2MB，暂不支持')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged.buffer
}

export async function fetchParsedFeed(url: string): Promise<ParsedFeed> {
  let current = parseFeedUrl(url)
  const fallbackTitle = current.hostname.replace(/^www\./, '')
  const signal = AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS)
  let response: Response | null = null

  for (let hop = 0; hop <= FEED_MAX_REDIRECTS; hop++) {
    try {
      response = await fetch(current, {
        redirect: 'manual',
        signal,
        headers: {
          accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          'user-agent': 'Mozilla/5.0 (compatible; langliu-rss/1.0)',
        },
      })
    } catch {
      throw new Error('无法连接到订阅源，请检查地址或稍后再试')
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) {
        throw new Error(`订阅源返回了 ${response.status}，无法读取`)
      }
      if (hop === FEED_MAX_REDIRECTS) {
        throw new Error('订阅源重定向次数过多，无法读取')
      }
      current = parseFeedUrl(location, current)
      continue
    }
    break
  }

  if (!response || !response.ok) {
    await response?.body?.cancel()
    throw new Error(`订阅源返回了 ${response?.status ?? '异常'}，无法读取`)
  }

  let buffer: ArrayBuffer
  try {
    buffer = await readResponseWithinLimit(response, FEED_MAX_BYTES)
  } catch (error) {
    if (error instanceof FeedSizeError) throw error
    throw new Error('无法连接到订阅源，请检查地址或稍后再试')
  }
  const parsed = parseFeed(decodeFeedXml(buffer))
  return { ...parsed, title: parsed.title || fallbackTitle }
}
