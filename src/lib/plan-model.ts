export const taskStatuses = ['backlog', 'todo', 'in_progress', 'done'] as const
export const taskPriorities = ['none', 'low', 'medium', 'high', 'urgent'] as const

export type TaskStatus = (typeof taskStatuses)[number]
export type TaskPriority = (typeof taskPriorities)[number]
