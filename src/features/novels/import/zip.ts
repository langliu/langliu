/**
 * 极简 ZIP 读取器，只给 EPUB 导入用。
 *
 * EPUB 本质上是一个 ZIP 包。浏览器没有现成的解压接口，为一个解压库多带几十 KB
 * 不划算，所以这里直接按格式读中央目录，解压交给浏览器内置的 DecompressionStream。
 * 条目内容按需解压，插图很多的大部头也不会一次性全部展开。
 */

const CENTRAL_DIR_HEADER = 0x02014b50
const LOCAL_FILE_HEADER = 0x04034b50
/** 中央目录在文件末尾，后面最多还能跟 64 KB 的注释 */
const MAX_END_SCAN = 22 + 0xffff

const STORED = 0
const DEFLATED = 8
const FLAG_ENCRYPTED = 0b1
const FLAG_UTF8 = 0b100000000000

type Entry = {
  method: number
  flags: number
  /** 压缩后的字节，直接指向原始缓冲区，不额外占内存 */
  data: Uint8Array<ArrayBuffer>
}

export class ZipReader {
  private readonly entries: Map<string, Entry>
  /** 条目名统一小写后的索引：ZIP 区分大小写，但 EPUB 里引用写错大小写很常见 */
  private readonly insensitive = new Map<string, string>()

  constructor(entries: Map<string, Entry>) {
    this.entries = entries
    for (const name of entries.keys()) {
      if (!this.insensitive.has(name.toLowerCase())) {
        this.insensitive.set(name.toLowerCase(), name)
      }
    }
  }

  /** 返回包里实际的条目名，找不到返回 null */
  find(name: string): string | null {
    if (this.entries.has(name)) {
      return name
    }
    return this.insensitive.get(name.toLowerCase()) ?? null
  }

  /** 文件名（不含目录，小写）→ 包里的条目名；同名的不止一个时是 null */
  private byBase: Map<string, string | null> | null = null

  /**
   * 和 find 一样，找不到再退一步按文件名找：有的书把目录里的路径写错了目录
   * （Text/text/part0001.html），整个包里只有这一个同名文件时才算它
   */
  locate(name: string): string | null {
    const exact = this.find(name)
    if (exact !== null) {
      return exact
    }
    if (!this.byBase) {
      this.byBase = new Map()
      for (const key of this.entries.keys()) {
        const base = key.slice(key.lastIndexOf('/') + 1).toLowerCase()
        if (this.byBase.has(base)) {
          this.byBase.set(base, null)
        } else {
          this.byBase.set(base, key)
        }
      }
    }
    return this.byBase.get(name.slice(name.lastIndexOf('/') + 1).toLowerCase()) ?? null
  }

  async bytes(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const entry = this.entries.get(name)
    if (!entry) {
      throw new Error(`EPUB 缺少文件：${name}`)
    }
    if (entry.flags & FLAG_ENCRYPTED) {
      throw new Error(`EPUB 里的 ${name} 已加密，无法读取`)
    }
    if (entry.method === STORED) {
      return entry.data
    }
    if (entry.method !== DEFLATED) {
      throw new Error(`EPUB 里的 ${name} 用了不支持的压缩方式`)
    }
    const stream = new Blob([entry.data])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  }
}

export function readZip(buffer: ArrayBuffer): ZipReader {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const end = findEndOfCentralDirectory(bytes)
  const count = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  if (count === 0xffff || offset === 0xffffffff) {
    throw new Error('暂不支持 ZIP64 格式的压缩包')
  }

  const entries = new Map<string, Entry>()
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== CENTRAL_DIR_HEADER) {
      throw new Error('EPUB 的目录已损坏')
    }
    const flags = view.getUint16(offset + 8, true)
    const method = view.getUint16(offset + 10, true)
    // 用了数据描述符时本地头里的长度是 0，所以压缩后的长度以中央目录为准
    const packedSize = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const local = view.getUint32(offset + 42, true)
    const name = decodeName(bytes.subarray(offset + 46, offset + 46 + nameLength), flags)
    offset += 46 + nameLength + extraLength + commentLength

    if (name.endsWith('/')) {
      continue
    }
    if (view.getUint32(local, true) !== LOCAL_FILE_HEADER) {
      throw new Error('EPUB 的目录已损坏')
    }
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    entries.set(name, { method, flags, data: bytes.subarray(start, start + packedSize) })
  }
  return new ZipReader(entries)
}

function findEndOfCentralDirectory(view: Uint8Array): number {
  const last = view.length - 22
  for (let i = last; i >= Math.max(0, last - MAX_END_SCAN); i--) {
    if (view[i] === 0x50 && view[i + 1] === 0x4b && view[i + 2] === 0x05 && view[i + 3] === 0x06) {
      return i
    }
  }
  throw new Error('不是有效的 EPUB 文件')
}

/** 文件名通常是 UTF-8；没打 UTF-8 标记又解不出 UTF-8 的，多半是中文工具打包的 GBK */
function decodeName(bytes: Uint8Array, flags: number): string {
  if (flags & FLAG_UTF8) {
    return new TextDecoder().decode(bytes)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gbk').decode(bytes)
  }
}
