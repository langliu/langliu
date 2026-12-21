import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { useEffect, useState, type ReactNode } from 'react'

import { GlobalNotFound } from '~/app/status-pages'
import { applyAppThemeClass, DEFAULT_APP_THEME, readAppTheme, useAppTheme } from '~/app/theme'
import { getAppTheme } from '~/app/theme-data'
import { Toaster } from '~/components/ui/toast'

import appCss from '~/styles/app.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: '导航' },
      { name: 'description', content: '个人导航' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.ico' },
    ],
  }),
  // 首屏主题：SSR 读 cookie 镜像，客户端直接读 localStorage，保证 <html> 上的主题一次到位
  loader: async () => ({
    theme:
      typeof document === 'undefined' ? await getAppTheme() : (readAppTheme() ?? DEFAULT_APP_THEME),
  }),
  component: RootComponent,
  // 应用里任何一级都对不上的地址：整屏显示
  notFoundComponent: GlobalNotFound,
  shellComponent: RootDocument,
})

function RootComponent() {
  return <Outlet />
}

function RootDocument({ children }: { children: ReactNode }) {
  const { theme: serverTheme } = Route.useLoaderData()
  // loader 带来的是 cookie 里的值，用于首屏与 hydration；之后以 localStorage 为准
  const theme = useAppTheme(serverTheme)
  // React 只负责首屏写入的 class，之后由 applyAppThemeClass 用 classList 增删主题类，
  // 避免整体覆盖 className 时把浏览器扩展加在 <html> 上的类一起抹掉
  const [initialTheme] = useState(theme)
  useEffect(() => {
    applyAppThemeClass(document.documentElement, theme)
  }, [theme])
  return (
    <html lang='zh-CN' className={initialTheme} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Toaster />
        {import.meta.env.DEV ? (
          <div className='relative z-40'>
            <TanStackRouterDevtools position='bottom-right' />
          </div>
        ) : null}
        <Scripts />
      </body>
    </html>
  )
}
