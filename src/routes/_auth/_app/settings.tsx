import { createFileRoute } from '@tanstack/react-router'

import { SettingsPage } from '~/features/settings/components/settings-page'
import { getSettings } from '~/features/settings/functions'

export const Route = createFileRoute('/_auth/_app/settings')({
  loader: async () => ({ items: await getSettings() }),
  head: () => ({ meta: [{ title: '设置' }] }),
  component: SettingsLayout,
})

function SettingsLayout() {
  const { items } = Route.useLoaderData()
  return <SettingsPage items={items} />
}
