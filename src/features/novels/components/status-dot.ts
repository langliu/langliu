import type { NovelStatus } from '../model'

export const novelStatusDot: Record<NovelStatus, string> = {
  serializing: 'bg-brand',
  completed: 'bg-emerald-400',
  paused: 'bg-amber-400',
}
