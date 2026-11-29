import { Circle, CircleCheck, CircleDashed, CircleDot, type LucideIcon } from 'lucide-react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import { taskPriorities, taskStatuses, type TaskPriority, type TaskStatus } from '~/lib/plan-model'

export const statusLabels: Record<TaskStatus, string> = {
  backlog: '待规划',
  todo: '待办',
  in_progress: '进行中',
  done: '已完成',
}

export const statusIcons: Record<TaskStatus, LucideIcon> = {
  backlog: CircleDashed,
  todo: Circle,
  in_progress: CircleDot,
  done: CircleCheck,
}

export const statusColors: Record<TaskStatus, string> = {
  backlog: 'text-muted-foreground',
  todo: 'text-sky-400',
  in_progress: 'text-amber-400',
  done: 'text-emerald-400',
}

export const statusTintBg: Record<TaskStatus, string> = {
  backlog: 'bg-muted/60 text-muted-foreground border-border/60',
  todo: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  in_progress: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  done: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
}

export const statusColumnAccent: Record<TaskStatus, string> = {
  backlog: 'from-zinc-400/20',
  todo: 'from-sky-400/25',
  in_progress: 'from-amber-400/25',
  done: 'from-emerald-400/25',
}

export const priorityLabels: Record<TaskPriority, string> = {
  none: '无优先级',
  low: '低',
  medium: '中',
  high: '高',
  urgent: '紧急',
}

export const priorityColors: Record<TaskPriority, string> = {
  none: 'text-muted-foreground',
  low: 'text-muted-foreground',
  medium: 'text-sky-400',
  high: 'text-amber-400',
  urgent: 'text-red-400',
}

export const priorityTintBg: Record<TaskPriority, string> = {
  none: 'bg-muted/40 text-muted-foreground border-border/60',
  low: 'bg-muted/50 text-muted-foreground border-border/60',
  medium: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  high: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  urgent: 'bg-red-500/10 text-red-400 border-red-500/25',
}

export const priorityRank: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
}

export const statusItems = taskStatuses.map((value) => ({ value, label: statusLabels[value] }))
export const priorityItems = taskPriorities.map((value) => ({
  value,
  label: priorityLabels[value],
}))

function toIsoDate(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function localIsoDate(offsetDays = 0) {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + offsetDays)
  return toIsoDate(date)
}

export function nextMondayIsoDate() {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  const day = date.getDay()
  const diff = day === 0 ? 1 : 8 - day
  date.setDate(date.getDate() + diff)
  return toIsoDate(date)
}

export type DueDateState = {
  label: string
  tone: 'overdue' | 'soon' | 'normal' | 'done'
  overdue: boolean
}

export function describeDueDate(dueDate: string, isDone: boolean): DueDateState {
  if (isDone) return { label: dueDate, tone: 'done', overdue: false }
  const parts = dueDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { label: dueDate, tone: 'normal', overdue: false }
  }
  const [year, month, day] = parts
  const target = new Date(year, month - 1, day)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000)

  if (diffDays < 0) {
    const overdueDays = -diffDays
    return {
      label: overdueDays === 1 ? '昨日逾期' : `逾期 ${overdueDays} 天`,
      tone: 'overdue',
      overdue: true,
    }
  }
  if (diffDays === 0) return { label: '今天', tone: 'soon', overdue: false }
  if (diffDays === 1) return { label: '明天', tone: 'soon', overdue: false }
  if (diffDays <= 6) return { label: `${diffDays} 天后`, tone: 'normal', overdue: false }
  if (year === today.getFullYear()) {
    return { label: `${month}月${day}日`, tone: 'normal', overdue: false }
  }
  return { label: dueDate, tone: 'normal', overdue: false }
}

export function isTaskOverdue(dueDate: string | null, status: TaskStatus) {
  if (!dueDate || status === 'done') return false
  return describeDueDate(dueDate, false).overdue
}

type PlanSelectProps<Value extends string> = Omit<
  Parameters<typeof Select<Value>>[0],
  'items' | 'children'
> & {
  items: { value: Value; label: string }[]
  triggerId?: string
  label?: string
  className?: string
  size?: 'default' | 'sm'
}

export function PlanSelect<Value extends string>({
  items,
  triggerId,
  label,
  className,
  size,
  ...props
}: PlanSelectProps<Value>) {
  return (
    <Select<Value> items={items} {...props}>
      <SelectTrigger id={triggerId} aria-label={label} className={className} size={size}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align='start' alignItemWithTrigger={false}>
        {items.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
