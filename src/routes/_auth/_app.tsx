import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'
import { ShellMenuProvider, useShellMenu } from '~/app/shell-menu'
import { NotFoundStatus } from '~/app/status-pages'

// RSS 阅读和章节编辑是分栏工作台，只让页面内部滚动
const LOCKED_PATH_RE = /^\/(?:rss(?:\/|$)|novels\/[^/]+\/chapters\/[^/]+$)/

// 登录后带侧栏的页面都挂在这里；阅读页（/read）留在 _auth 下保持无侧栏
export const Route = createFileRoute('/_auth/_app')({
  loader: loadShellData,
  component: AppLayout,
  // 应用里没有的地址：保留侧栏，正文位置显示 404
  notFoundComponent: AppNotFound,
})

function AppLayout() {
  return (
    <ShellFrame>
      <Outlet />
    </ShellFrame>
  )
}

function AppNotFound() {
  return (
    <ShellFrame>
      <NotFoundStatus />
    </ShellFrame>
  )
}

/** 工作台外壳只在这里组装；页面通过加载器返回的 `menu` 点亮各自的侧栏分组。 */
function ShellFrame({ children }: { children: ReactNode }) {
  return (
    <ShellMenuProvider>
      <ShellBody>{children}</ShellBody>
    </ShellMenuProvider>
  )
}

function ShellBody({ children }: { children: ReactNode }) {
  const { email } = Route.useRouteContext()
  const { board, novels } = Route.useLoaderData()
  const menu = useShellMenu()
  const lockViewport = useLocation({
    select: (location) => LOCKED_PATH_RE.test(location.pathname),
  })

  return (
    <AppShell email={email} board={board} novels={novels} {...menu} lockViewport={lockViewport}>
      {children}
    </AppShell>
  )
}
