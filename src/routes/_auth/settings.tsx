import { createFileRoute } from '@tanstack/react-router'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'
import { SettingsPage } from '~/features/settings/components/settings-page'
import { getSettings } from '~/features/settings/functions'

export const Route = createFileRoute('/_auth/settings')({
  loader: async () => {
    const [shell, items] = await Promise.all([loadShellData(), getSettings()])
    return { ...shell, items }
  },
  head: () => ({ meta: [{ title: '设置' }] }),
  component: SettingsLayout,
})

function SettingsLayout() {
  const { email } = Route.useRouteContext()
  const { board, novels, items } = Route.useLoaderData()

  return (
    <AppShell email={email} board={board} novels={novels}>
      <SettingsPage items={items} />
    </AppShell>
  )
}
