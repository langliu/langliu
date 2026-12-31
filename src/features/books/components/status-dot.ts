import type { BookStatus } from '../model'

export const bookStatusDot: Record<BookStatus, string> = {
  serializing: 'bg-brand',
  completed: 'bg-emerald-400',
  paused: 'bg-amber-400',
}
