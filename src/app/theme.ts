import { useCallback, useSyncExternalStore } from 'react'

/** 应用级白天 / 黑夜模式；阅读器内部的 5 套排版主题是独立设置，不在这里。 */
export type AppTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'langliu.theme'
/** localStorage 的 cookie 镜像：SSR 首屏直接读到主题，刷新时不会先暗后亮闪一下。 */
export const THEME_COOKIE = 'langliu-theme'
const THEME_EVENT = 'langliu:theme-change'
const COOKIE_MAX_AGE = 31536000

export const DEFAULT_APP_THEME: AppTheme = 'dark'

export function parseAppTheme(value: string | null | undefined): AppTheme | null {
  return value === 'light' || value === 'dark' ? value : null
}

export function readAppThemeFromCookieHeader(
  cookieHeader: string | null | undefined,
): AppTheme | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name !== THEME_COOKIE) continue
    try {
      return parseAppTheme(decodeURIComponent(rest.join('=')))
    } catch {
      return null
    }
  }
  return null
}

export function appThemeCookie(theme: AppTheme): string {
  return `${THEME_COOKIE}=${theme}; Path=/; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`
}

/** 只在浏览器里调用；没有存过时返回 null。 */
export function readAppTheme(): AppTheme | null {
  return parseAppTheme(localStorage.getItem(THEME_STORAGE_KEY))
}

/** 写入 localStorage 并同步 cookie，同页的 useAppTheme 立即更新，其它标签页通过 storage 事件同步。 */
export function writeAppTheme(theme: AppTheme): void {
  localStorage.setItem(THEME_STORAGE_KEY, theme)
  document.cookie = appThemeCookie(theme)
  window.dispatchEvent(new Event(THEME_EVENT))
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(THEME_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(THEME_EVENT, onChange)
  }
}

/** 切换的那两帧加在 <html> 上：app.css 里用它关掉全页过渡 */
export const THEME_SWITCHING_CLASS = 'theme-switching'
const switchingCount = new WeakMap<HTMLElement, number>()

/**
 * 把主题类写到根节点上。页面里一百多处 transition 的时长各不相同，主题一变会出现半明半暗的中间态，
 * 所以切换时先加 .theme-switching 关掉过渡，等新样式渲染过一帧再恢复。
 */
export function applyAppThemeClass(root: HTMLElement, theme: AppTheme): void {
  const isDark = theme === 'dark'
  if (root.classList.contains('dark') === isDark && root.classList.contains('light') === !isDark) {
    return
  }
  root.classList.add(THEME_SWITCHING_CLASS)
  root.classList.toggle('dark', isDark)
  root.classList.toggle('light', !isDark)
  // 两帧内连点的话，等最后一次切换渲染完再移除
  switchingCount.set(root, (switchingCount.get(root) ?? 0) + 1)
  requestAnimationFrame(() =>
    // 不能在样式计算前移除：过渡看的是变化后的 transition 值，同一帧移除等于没关
    requestAnimationFrame(() => {
      const left = (switchingCount.get(root) ?? 1) - 1
      if (left > 0) {
        switchingCount.set(root, left)
      } else {
        switchingCount.delete(root)
        root.classList.remove(THEME_SWITCHING_CLASS)
      }
    }),
  )
}

/**
 * 服务端渲染与 hydration 阶段使用 loader 带来的 serverTheme（来自 cookie），
 * 之后以 localStorage 为准；localStorage 为空时沿用 serverTheme，避免 hydration 不一致。
 */
export function useAppTheme(serverTheme: AppTheme): AppTheme {
  const getSnapshot = useCallback(() => readAppTheme() ?? serverTheme, [serverTheme])
  return useSyncExternalStore(subscribe, getSnapshot, () => serverTheme)
}
