import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import type { ReactNode } from 'react'

import { GlobalNotFound } from '~/app/status-pages'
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
  component: RootComponent,
  // 应用里任何一级都对不上的地址：整屏显示
  notFoundComponent: GlobalNotFound,
  shellComponent: RootDocument,
})

function RootComponent() {
  return <Outlet />
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang='zh-CN' className='dark'>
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
