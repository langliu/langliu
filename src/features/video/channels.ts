import { Baby, Cloud, Database, Tv, type LucideIcon } from 'lucide-react'

import { videoCatalog } from './catalog'

export const channelIcons = new Map<string, LucideIcon>([
  ['online', Tv],
  ['database', Database],
  ['cloud', Cloud],
  ['korean', Baby],
])

export const videoChannels = videoCatalog.map(({ id, category, data }) => ({
  id,
  label: category,
  count: data.length,
  icon: channelIcons.get(id) ?? Tv,
}))
