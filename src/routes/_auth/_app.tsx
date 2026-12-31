import { createFileRoute, Outlet, useLocation, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'
import { ShellMenuProvider, useShellMenu } from '~/app/shell-menu'
import { NotFoundStatus } from '~/app/status-pages'
import { isReaderRoute } from '~/features/books/model'

// RSS 阅读和章节编辑是分栏工作台，只让页面内部滚动
const LOCKED_PATH_RE = /^\/(?:rss(?:\/|$)|books\/[^/]+\/chapters\/[^/]+$)/

// 登录后带侧栏的页面都挂在这里；阅读页也挂在 /books 下，但不带外壳
export const Route = createFileRoute('/_auth/_app')({
  loader: loadShellData,
  component: AppLayout,
  // 应用里没有的地址：保留侧栏，正文位置显示 404
  notFoundComponent: AppNotFound,
})

function AppLayout() {
  // 跟着已渲染的 matches 走：location 在导航开始就变，resolvedLocation 又晚一拍，
  // 用它们外壳都会和 <Outlet /> 里的页面错开一帧
  const bare = useRouterState({ select: (state) => isReaderRoute(state.matches) })
  return bare ? (
    <Outlet />
  ) : (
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
  const { board } = Route.useLoaderData()
  const menu = useShellMenu()
  const lockViewport = useLocation({
    select: (location) => LOCKED_PATH_RE.test(location.pathname),
  })

  return (
    <AppShell email={email} board={board} {...menu} lockViewport={lockViewport}>
      {children}
    </AppShell>
  )
}
