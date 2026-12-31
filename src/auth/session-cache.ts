/**
 * 会话查询的短缓存：同一时刻只发一个请求，TTL 内复用结果。
 * 不管理登录态本身，登录/登出后由调用方 clear()。
 */
export function createSessionCache<T>(
  load: () => Promise<T>,
  ttlMs: number,
  now: () => number = () => Date.now(),
) {
  let generation = 0
  let cached: { at: number; value: T } | null = null
  let inflight: Promise<T> | null = null

  return {
    get(): Promise<T> {
      if (cached && now() - cached.at < ttlMs) {
        return Promise.resolve(cached.value)
      }
      if (!inflight) {
        const gen = generation
        inflight = load()
          .then((value) => {
            if (gen === generation) {
              cached = { at: now(), value }
            }
            return value
          })
          .finally(() => {
            if (gen === generation) {
              inflight = null
            }
          })
      }
      return inflight
    },
    clear() {
      generation++
      cached = null
      inflight = null
    },
  }
}
