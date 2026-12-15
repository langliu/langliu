import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'

const CHAPTER_EDITOR_PATH_RE = /^\/novels\/[^/]+\/chapters\/[^/]+$/

// 导航与小说后台共用这个带二级侧栏的外壳；阅读页（/read）留在 _auth 下保持无侧栏沉浸阅读
export const Route = createFileRoute('/_auth/_app')({
  loader: loadShellData,
  component: AppLayout,
})

function AppLayout() {
  const { email } = Route.useRouteContext()
  const { board, novels } = Route.useLoaderData()
  const lockViewport = useLocation({
    select: (location) => CHAPTER_EDITOR_PATH_RE.test(location.pathname),
  })

  return (
    <AppShell email={email} board={board} novels={novels} lockViewport={lockViewport}>
      <Outlet />
    </AppShell>
  )
}
