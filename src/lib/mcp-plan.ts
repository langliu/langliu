import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { and, asc, desc, eq, getTableColumns, inArray, or, sql } from 'drizzle-orm'
import { z } from 'zod'

import { getDb } from './db'
import { readTaskDescription, taskDescriptionLimit, writeTaskDescription } from './plan-description'
import { taskPriorities, taskStatuses, type TaskPriority, type TaskStatus } from './plan-model'
import {
  planProject,
  planTask,
  planTaskDependency,
  planTaskRelation,
  planTaskSequence,
  user,
} from './schema'

type PlanDb = ReturnType<typeof getDb>

const statusLabels: Record<TaskStatus, string> = {
  backlog: '待规划',
  todo: '待办',
  in_progress: '进行中',
  done: '已完成',
}

const priorityLabels: Record<TaskPriority, string> = {
  none: '无优先级',
  low: '低',
  medium: '中',
  high: '高',
  urgent: '紧急',
}

const TASK_NUMBER_RE = /^(?:task-|#)?(\d+)$/i

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] }
}

function errorContent(message: string) {
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: message }],
  }
}

function formatTaskNumber(num: number) {
  return `TASK-${num}`
}

async function resolveOwnerId(db: PlanDb): Promise<string> {
  const [admin] = await db
    .select({ id: user.id })
    .from(user)
    .orderBy(asc(user.createdAt), asc(user.id))
    .limit(1)
  if (!admin) {
    throw new Error('尚未初始化管理员账号，请先在网页端注册后再使用项目管理工具。')
  }
  return admin.id
}

function ownedProjectsQuery(db: PlanDb, ownerId: string) {
  return db.select({ id: planProject.id }).from(planProject).where(eq(planProject.ownerId, ownerId))
}

async function resolveProject(db: PlanDb, ownerId: string, ref?: string) {
  const rows = await db
    .select({
      id: planProject.id,
      name: planProject.name,
      description: planProject.description,
    })
    .from(planProject)
    .where(eq(planProject.ownerId, ownerId))
    .orderBy(asc(planProject.name), asc(planProject.id))

  if (!ref) {
    if (rows.length === 1) return rows[0]
    if (rows.length === 0) throw new Error('还没有任何项目，请先使用 create_project 创建项目。')
    throw new Error(
      `当前有 ${rows.length} 个项目，请指定 project（项目 ID 或名称）：${rows.map((p) => p.name).join('、')}`,
    )
  }

  const trimmed = ref.trim()
  const byId = rows.find((p) => p.id === trimmed)
  if (byId) return byId
  const byName = rows.filter((p) => p.name === trimmed)
  if (byName.length === 1) return byName[0]
  if (byName.length > 1) throw new Error(`存在多个同名项目「${trimmed}」，请改用项目 ID。`)
  throw new Error(`找不到项目「${trimmed}」。`)
}

async function resolveTask(db: PlanDb, ownerId: string, ref: string, projectId?: string) {
  const trimmed = ref.trim()
  const owned = ownedProjectsQuery(db, ownerId)
  const scope = projectId ? eq(planTask.projectId, projectId) : inArray(planTask.projectId, owned)

  const match = TASK_NUMBER_RE.exec(trimmed)
  if (match) {
    const num = Number(match[1])
    const [found] = await db
      .select()
      .from(planTask)
      .where(and(scope, eq(planTask.number, num)))
      .limit(1)
    if (found) return found
  }

  const [byId] = await db
    .select()
    .from(planTask)
    .where(and(scope, eq(planTask.id, trimmed)))
    .limit(1)
  if (byId) return byId

  throw new Error(
    projectId
      ? `在当前项目中找不到任务「${trimmed}」（支持传 TASK-编号 或任务 UUID）。`
      : `找不到任务「${trimmed}」（支持传 TASK-编号 或任务 UUID）。`,
  )
}

async function loadWorkspace(db: PlanDb, ownerId: string) {
  const { ownerId: ownerColumn, ...projectFields } = getTableColumns(planProject)
  const taskFields = getTableColumns(planTask)
  const owned = ownedProjectsQuery(db, ownerId)
  const [projects, tasks, relations, dependencies] = await db.batch([
    db
      .select(projectFields)
      .from(planProject)
      .where(eq(ownerColumn, ownerId))
      .orderBy(asc(planProject.name), asc(planProject.id)),
    db
      .select(taskFields)
      .from(planTask)
      .where(inArray(planTask.projectId, owned))
      .orderBy(desc(planTask.createdAt), asc(planTask.id)),
    db
      .select({ a: planTaskRelation.taskAId, b: planTaskRelation.taskBId })
      .from(planTaskRelation)
      .where(inArray(planTaskRelation.projectId, owned)),
    db
      .select({
        blocker: planTaskDependency.blockerTaskId,
        blocked: planTaskDependency.blockedTaskId,
      })
      .from(planTaskDependency)
      .where(inArray(planTaskDependency.projectId, owned)),
  ])

  const lookup = new Map(
    tasks.map((task) => [
      task.id,
      {
        ...task,
        relatedTaskIds: [] as string[],
        blockedByTaskIds: [] as string[],
        blockingTaskIds: [] as string[],
      },
    ]),
  )
  for (const { a, b } of relations) {
    lookup.get(a)?.relatedTaskIds.push(b)
    lookup.get(b)?.relatedTaskIds.push(a)
  }
  for (const { blocker, blocked } of dependencies) {
    lookup.get(blocker)?.blockingTaskIds.push(blocked)
    lookup.get(blocked)?.blockedByTaskIds.push(blocker)
  }
  return { projects, tasks: Array.from(lookup.values()) }
}

function isCycleError(error: unknown) {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (cause.message.includes('plan_task_dependency_cycle')) return true
  }
  return false
}

export function registerPlanMcpTools(server: McpServer) {
  server.registerTool(
    'list_projects',
    {
      title: '列出全部项目',
      description: '列出项目管理中的所有项目及每个项目各状态的任务统计。',
      inputSchema: {},
    },
    async () => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const { projects, tasks } = await loadWorkspace(db, ownerId)
        return jsonContent(
          projects.map((project) => {
            const items = tasks.filter((task) => task.projectId === project.id)
            const counts = { backlog: 0, todo: 0, in_progress: 0, done: 0 }
            for (const item of items) counts[item.status] += 1
            return {
              id: project.id,
              name: project.name,
              description: project.description,
              totalTasks: items.length,
              counts,
            }
          }),
        )
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '列出项目失败')
      }
    },
  )

  server.registerTool(
    'create_project',
    {
      title: '新建项目',
      description: '在项目管理中创建一个新项目。',
      inputSchema: {
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(2000).default(''),
      },
    },
    async ({ name, description }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const id = crypto.randomUUID()
        await db.insert(planProject).values({ id, ownerId, name, description })
        return jsonContent({ ok: true, id, name, description })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '创建项目失败')
      }
    },
  )

  server.registerTool(
    'update_project',
    {
      title: '更新项目',
      description: '修改指定项目的名称或描述（支持传项目 ID 或项目名）。',
      inputSchema: {
        project: z.string().trim().min(1),
        name: z.string().trim().min(1).max(100).optional(),
        description: z.string().trim().max(2000).optional(),
      },
    },
    async ({ project: projectRef, name, description }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const target = await resolveProject(db, ownerId, projectRef)
        const patch: { name?: string; description?: string } = {}
        if (name !== undefined) patch.name = name
        if (description !== undefined) patch.description = description
        if (Object.keys(patch).length === 0) {
          return errorContent('请至少提供 name 或 description 中的一项。')
        }
        await db
          .update(planProject)
          .set(patch)
          .where(and(eq(planProject.id, target.id), eq(planProject.ownerId, ownerId)))
        return jsonContent({
          ok: true,
          id: target.id,
          name: patch.name ?? target.name,
          description: patch.description ?? target.description,
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '更新项目失败')
      }
    },
  )

  server.registerTool(
    'delete_project',
    {
      title: '删除项目',
      description: '删除指定项目及其包含的所有任务（不可撤销）。支持传项目 ID 或项目名。',
      inputSchema: {
        project: z.string().trim().min(1),
      },
    },
    async ({ project: projectRef }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const target = await resolveProject(db, ownerId, projectRef)
        await db
          .delete(planProject)
          .where(and(eq(planProject.id, target.id), eq(planProject.ownerId, ownerId)))
        return jsonContent({ ok: true, deletedProject: { id: target.id, name: target.name } })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '删除项目失败')
      }
    },
  )

  server.registerTool(
    'list_tasks',
    {
      title: '列出任务',
      description:
        '列出项目任务，支持按项目、状态、优先级、标签、关键词、是否未完成、是否受阻筛选。',
      inputSchema: {
        project: z.string().trim().min(1).optional(),
        status: z.enum(taskStatuses).optional(),
        priority: z.enum(taskPriorities).optional(),
        tag: z.string().trim().min(1).optional(),
        query: z.string().trim().min(1).optional(),
        onlyOpen: z.boolean().optional(),
        onlyBlocked: z.boolean().optional(),
        limit: z.number().int().min(1).max(200).default(50),
      },
    },
    async ({ project: projectRef, status, priority, tag, query, onlyOpen, onlyBlocked, limit }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const targetProject = projectRef ? await resolveProject(db, ownerId, projectRef) : null
        const { projects, tasks } = await loadWorkspace(db, ownerId)
        const projectNameById = new Map(projects.map((p) => [p.id, p.name]))
        const taskNumberById = new Map(tasks.map((t) => [t.id, formatTaskNumber(t.number)]))
        const unfinished = new Set(tasks.filter((t) => t.status !== 'done').map((t) => t.id))
        const childStats = new Map<string, { total: number; done: number }>()
        for (const item of tasks) {
          if (!item.parentId) continue
          const cur = childStats.get(item.parentId) ?? { total: 0, done: 0 }
          cur.total += 1
          if (item.status === 'done') cur.done += 1
          childStats.set(item.parentId, cur)
        }

        const needle = query?.toLowerCase()
        const filtered = tasks.filter((task) => {
          if (targetProject && task.projectId !== targetProject.id) return false
          if (status && task.status !== status) return false
          if (priority && task.priority !== priority) return false
          if (onlyOpen && task.status === 'done') return false
          if (tag && !task.tags.includes(tag)) return false
          const blocked =
            task.status !== 'done' && task.blockedByTaskIds.some((id) => unfinished.has(id))
          if (onlyBlocked && !blocked) return false
          if (
            needle &&
            ![
              formatTaskNumber(task.number),
              task.title,
              readTaskDescription(task.description).text,
              projectNameById.get(task.projectId),
              ...task.tags,
            ].some((v) => v?.toLowerCase().includes(needle))
          ) {
            return false
          }
          return true
        })

        return jsonContent({
          total: filtered.length,
          tasks: filtered.slice(0, limit).map((task) => {
            const blocked =
              task.status !== 'done' && task.blockedByTaskIds.some((id) => unfinished.has(id))
            const children = childStats.get(task.id)
            return {
              number: formatTaskNumber(task.number),
              id: task.id,
              projectId: task.projectId,
              projectName: projectNameById.get(task.projectId) ?? '',
              title: task.title,
              status: task.status,
              statusLabel: statusLabels[task.status],
              priority: task.priority,
              priorityLabel: priorityLabels[task.priority],
              dueDate: task.dueDate,
              tags: task.tags,
              blocked,
              parentNumber: task.parentId ? (taskNumberById.get(task.parentId) ?? null) : null,
              subtasks: children ? `${children.done}/${children.total}` : null,
            }
          }),
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '列出任务失败')
      }
    },
  )

  server.registerTool(
    'get_task',
    {
      title: '查看任务详情',
      description:
        '查看单个任务的完整信息（含 Markdown 描述、子任务、阻塞依赖和关联任务）。支持传 TASK-编号 或 UUID。',
      inputSchema: {
        task: z.string().trim().min(1),
      },
    },
    async ({ task: taskRef }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const target = await resolveTask(db, ownerId, taskRef)
        const { projects, tasks } = await loadWorkspace(db, ownerId)
        const full = tasks.find((t) => t.id === target.id)
        if (!full) return errorContent('任务不存在。')
        const projectName = projects.find((p) => p.id === full.projectId)?.name ?? ''
        const brief = (item: (typeof tasks)[number]) => ({
          number: formatTaskNumber(item.number),
          id: item.id,
          title: item.title,
          status: item.status,
          statusLabel: statusLabels[item.status],
        })

        const parent = full.parentId ? tasks.find((t) => t.id === full.parentId) : undefined
        const children = tasks.filter((t) => t.parentId === full.id)
        const blockers = tasks.filter((t) => full.blockedByTaskIds.includes(t.id))
        const blocking = tasks.filter((t) => full.blockingTaskIds.includes(t.id))
        const related = tasks.filter((t) => full.relatedTaskIds.includes(t.id))

        return jsonContent({
          number: formatTaskNumber(full.number),
          id: full.id,
          projectId: full.projectId,
          projectName,
          title: full.title,
          description: readTaskDescription(full.description).text,
          status: full.status,
          statusLabel: statusLabels[full.status],
          priority: full.priority,
          priorityLabel: priorityLabels[full.priority],
          dueDate: full.dueDate,
          tags: full.tags,
          blocked: full.status !== 'done' && blockers.some((b) => b.status !== 'done'),
          parent: parent ? brief(parent) : null,
          subtasks: children.map(brief),
          blockedBy: blockers.map(brief),
          blocking: blocking.map(brief),
          related: related.map(brief),
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '读取任务详情失败')
      }
    },
  )

  server.registerTool(
    'create_task',
    {
      title: '新建任务',
      description:
        '在指定项目中创建新任务（自动分配 TASK-N 编号）。支持 Markdown 描述、优先级、截止日期、标签、父任务与前置/关联任务。',
      inputSchema: {
        project: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe('所属项目 ID 或名称；若只有一个项目可省略'),
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(taskDescriptionLimit).optional(),
        status: z.enum(taskStatuses).default('todo'),
        priority: z.enum(taskPriorities).default('none'),
        dueDate: z.iso.date().nullable().optional(),
        tags: z.array(z.string().trim().min(1).max(32)).max(20).default([]),
        parentTask: z.string().trim().min(1).optional().describe('父任务编号（如 TASK-1）或 UUID'),
        blockedBy: z
          .array(z.string().trim().min(1))
          .max(20)
          .default([])
          .describe('前置阻塞任务列表（TASK-编号 或 UUID）'),
        relatedTo: z
          .array(z.string().trim().min(1))
          .max(20)
          .default([])
          .describe('关联任务列表（TASK-编号 或 UUID）'),
      },
    },
    async ({
      project: projectRef,
      title,
      description,
      status,
      priority,
      dueDate,
      tags,
      parentTask,
      blockedBy,
      relatedTo,
    }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const targetProject = await resolveProject(db, ownerId, projectRef)
        const taskId = crypto.randomUUID()

        let parentId: string | null = null
        if (parentTask) {
          const parent = await resolveTask(db, ownerId, parentTask, targetProject.id)
          if (parent.parentId) {
            return errorContent('父任务本身已是子任务，只支持两级父子结构。')
          }
          parentId = parent.id
        }

        const blockerIds = [
          ...new Set(
            await Promise.all(
              blockedBy.map((ref) =>
                resolveTask(db, ownerId, ref, targetProject.id).then((t) => t.id),
              ),
            ),
          ),
        ]
        const relatedIds = [
          ...new Set(
            await Promise.all(
              relatedTo.map((ref) =>
                resolveTask(db, ownerId, ref, targetProject.id).then((t) => t.id),
              ),
            ),
          ),
        ]

        const encodedDescription = description ? writeTaskDescription(description) : ''
        const uniqueTags = [...new Set(tags.map((t) => t.trim()).filter(Boolean))]
        const sequenceId = eq(planTaskSequence.id, 'task')

        await db.batch([
          db
            .update(planTaskSequence)
            .set({ lastNumber: sql`${planTaskSequence.lastNumber} + 1` })
            .where(sequenceId),
          db.insert(planTask).values({
            id: taskId,
            projectId: targetProject.id,
            title,
            description: encodedDescription,
            status,
            priority,
            dueDate: dueDate ?? null,
            tags: uniqueTags,
            parentId,
            createdAt: Date.now(),
            number: sql`(${db.select({ number: planTaskSequence.lastNumber }).from(planTaskSequence).where(sequenceId)})`,
          }),
          ...relatedIds.map((other) =>
            db.insert(planTaskRelation).values({
              id: crypto.randomUUID(),
              projectId: targetProject.id,
              taskAId: taskId < other ? taskId : other,
              taskBId: taskId < other ? other : taskId,
            }),
          ),
          ...blockerIds.map((blockerTaskId) =>
            db.insert(planTaskDependency).values({
              id: crypto.randomUUID(),
              projectId: targetProject.id,
              blockerTaskId,
              blockedTaskId: taskId,
            }),
          ),
        ])

        const [created] = await db
          .select({ number: planTask.number })
          .from(planTask)
          .where(eq(planTask.id, taskId))
          .limit(1)

        return jsonContent({
          ok: true,
          id: taskId,
          number: created ? formatTaskNumber(created.number) : undefined,
          project: targetProject.name,
          title,
          status,
          priority,
          dueDate: dueDate ?? null,
          tags: uniqueTags,
        })
      } catch (error) {
        if (isCycleError(error)) {
          return errorContent('不能添加此前置任务：它会形成循环依赖。')
        }
        return errorContent(error instanceof Error ? error.message : '创建任务失败')
      }
    },
  )

  server.registerTool(
    'update_task',
    {
      title: '更新任务',
      description:
        '局部更新任务字段（状态、优先级、标题、Markdown 描述、截止日期、标签、父任务、阻塞依赖或关联任务）。支持传 TASK-编号 或 UUID。',
      inputSchema: {
        task: z.string().trim().min(1),
        title: z.string().trim().min(1).max(200).optional(),
        description: z.string().trim().max(taskDescriptionLimit).optional(),
        status: z.enum(taskStatuses).optional(),
        priority: z.enum(taskPriorities).optional(),
        dueDate: z.iso.date().nullable().optional(),
        tags: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
        parentTask: z.string().trim().min(1).nullable().optional(),
        blockedBy: z.array(z.string().trim().min(1)).max(20).optional(),
        relatedTo: z.array(z.string().trim().min(1)).max(20).optional(),
      },
    },
    async ({
      task: taskRef,
      title,
      description,
      status,
      priority,
      dueDate,
      tags,
      parentTask,
      blockedBy,
      relatedTo,
    }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const existing = await resolveTask(db, ownerId, taskRef)

        const patch: Partial<typeof planTask.$inferInsert> = {}
        if (title !== undefined) patch.title = title
        if (description !== undefined) patch.description = writeTaskDescription(description)
        if (status !== undefined) patch.status = status
        if (priority !== undefined) patch.priority = priority
        if (dueDate !== undefined) patch.dueDate = dueDate
        if (tags !== undefined) patch.tags = [...new Set(tags.map((t) => t.trim()).filter(Boolean))]

        if (parentTask !== undefined) {
          if (parentTask === null) {
            patch.parentId = null
          } else {
            const parent = await resolveTask(db, ownerId, parentTask, existing.projectId)
            if (parent.id === existing.id) return errorContent('不能将任务设为自身的父任务。')
            if (parent.parentId) return errorContent('父任务本身已是子任务，只支持两级父子结构。')
            const [hasChild] = await db
              .select({ id: planTask.id })
              .from(planTask)
              .where(eq(planTask.parentId, existing.id))
              .limit(1)
            if (hasChild) return errorContent('当前任务已有子任务，不能再设置父任务。')
            patch.parentId = parent.id
          }
        }

        const blockerIds =
          blockedBy !== undefined
            ? [
                ...new Set(
                  await Promise.all(
                    blockedBy.map((ref) =>
                      resolveTask(db, ownerId, ref, existing.projectId).then((t) => t.id),
                    ),
                  ),
                ),
              ]
            : undefined
        const relatedIds =
          relatedTo !== undefined
            ? [
                ...new Set(
                  await Promise.all(
                    relatedTo.map((ref) =>
                      resolveTask(db, ownerId, ref, existing.projectId).then((t) => t.id),
                    ),
                  ),
                ),
              ]
            : undefined

        if (blockerIds?.includes(existing.id) || relatedIds?.includes(existing.id)) {
          return errorContent('不能将任务与自身关联或阻塞。')
        }

        if (
          Object.keys(patch).length === 0 &&
          blockerIds === undefined &&
          relatedIds === undefined
        ) {
          return errorContent('请至少提供一个需要更新的字段。')
        }

        const statements = []
        if (Object.keys(patch).length > 0) {
          statements.push(db.update(planTask).set(patch).where(eq(planTask.id, existing.id)))
        }
        if (relatedIds !== undefined) {
          statements.push(
            db
              .delete(planTaskRelation)
              .where(
                and(
                  eq(planTaskRelation.projectId, existing.projectId),
                  or(
                    eq(planTaskRelation.taskAId, existing.id),
                    eq(planTaskRelation.taskBId, existing.id),
                  ),
                ),
              ),
          )
          for (const other of relatedIds) {
            statements.push(
              db.insert(planTaskRelation).values({
                id: crypto.randomUUID(),
                projectId: existing.projectId,
                taskAId: existing.id < other ? existing.id : other,
                taskBId: existing.id < other ? other : existing.id,
              }),
            )
          }
        }
        if (blockerIds !== undefined) {
          statements.push(
            db
              .delete(planTaskDependency)
              .where(
                and(
                  eq(planTaskDependency.projectId, existing.projectId),
                  eq(planTaskDependency.blockedTaskId, existing.id),
                ),
              ),
          )
          for (const blockerTaskId of blockerIds) {
            statements.push(
              db.insert(planTaskDependency).values({
                id: crypto.randomUUID(),
                projectId: existing.projectId,
                blockerTaskId,
                blockedTaskId: existing.id,
              }),
            )
          }
        }

        if (statements.length === 1) {
          await statements[0]
        } else if (statements.length > 1) {
          await db.batch(statements as [(typeof statements)[0], ...typeof statements])
        }

        return jsonContent({
          ok: true,
          id: existing.id,
          number: formatTaskNumber(existing.number),
          title: patch.title ?? existing.title,
          status: patch.status ?? existing.status,
          priority: patch.priority ?? existing.priority,
          dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
        })
      } catch (error) {
        if (isCycleError(error)) {
          return errorContent('不能添加此前置任务：它会形成循环依赖。')
        }
        return errorContent(error instanceof Error ? error.message : '更新任务失败')
      }
    },
  )

  server.registerTool(
    'delete_task',
    {
      title: '删除任务',
      description: '永久删除指定任务（子任务保留为独立任务）。支持传 TASK-编号 或 UUID。',
      inputSchema: {
        task: z.string().trim().min(1),
      },
    },
    async ({ task: taskRef }) => {
      try {
        const db = getDb()
        const ownerId = await resolveOwnerId(db)
        const target = await resolveTask(db, ownerId, taskRef)
        await db.delete(planTask).where(eq(planTask.id, target.id))
        return jsonContent({
          ok: true,
          deletedTask: {
            id: target.id,
            number: formatTaskNumber(target.number),
            title: target.title,
          },
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '删除任务失败')
      }
    },
  )
}
