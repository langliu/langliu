import { createFileRoute, Outlet } from '@tanstack/react-router'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'
import { listImages } from '~/features/image/functions'

export const Route = createFileRoute('/_auth/images')({
  loader: async () => {
    const [shell, gallery] = await Promise.all([loadShellData(), listImages()])
    return { ...shell, gallery }
  },
  head: () => ({ meta: [{ title: 'AI 生图' }] }),
  component: ImagesPage,
})

function ImagesPage() {
  const { email } = Route.useRouteContext()
  const { board, novels, gallery } = Route.useLoaderData()

  return (
    <AppShell email={email} board={board} novels={novels} imageCount={gallery.images.length}>
      <Outlet />
    </AppShell>
  )
}
