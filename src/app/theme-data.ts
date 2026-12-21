import { createServerFn } from '@tanstack/react-start'

import { DEFAULT_APP_THEME, readAppThemeFromCookieHeader } from './theme'

/** 供根路由 loader 在 SSR 时读取主题 cookie 镜像。 */
export const getAppTheme = createServerFn({ method: 'GET' }).handler(async () => {
  const { getRequestHeader } = await import('@tanstack/react-start/server')
  return readAppThemeFromCookieHeader(getRequestHeader('cookie')) ?? DEFAULT_APP_THEME
})
