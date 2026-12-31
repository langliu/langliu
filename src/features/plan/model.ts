export const taskStatuses = ['backlog', 'todo', 'in_progress', 'done'] as const
export const taskPriorities = ['none', 'low', 'medium', 'high', 'urgent'] as const

export type TaskStatus = (typeof taskStatuses)[number]
export type TaskPriority = (typeof taskPriorities)[number]

export const statusLabels: Record<TaskStatus, string> = {
  backlog: '待规划',
  todo: '待办',
  in_progress: '进行中',
  done: '已完成',
}

export const priorityLabels: Record<TaskPriority, string> = {
  none: '无优先级',
  low: '低',
  medium: '中',
  high: '高',
  urgent: '紧急',
}

export function taskNumber(task: { number: number }) {
  return `TASK-${task.number}`
}

// 截止日期已按 ISO 日历日期校验，列表统计和筛选复用同一个本地日期。
export function isTaskOverdue(dueDate: string | null, status: TaskStatus, today: string) {
  return !!dueDate && status !== 'done' && dueDate < today
}
