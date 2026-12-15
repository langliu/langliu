import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { firstUserId } from '~/auth/users.server'
import type { Database } from '~/lib/db.server'
import { errorContent, jsonContent } from '~/lib/mcp-response'

import { readTaskDescription, taskDescriptionLimit, writeTaskDescription } from './description'
import { taskPriorities, taskStatuses, taskNumber, priorityLabels, statusLabels } from './model'
import {
  loadWorkspace,
  listProjects,
  findTask,
  saveProject,
  saveTask,
  deleteTask,
  deleteProject,
  type TaskPatch,
} from './store.server'

const TASK_NUMBER_RE = /^(?:task-|#)?(\d+)$/i

async function resolveOwnerId(db: Database): Promise<string> {
  const admin = await firstUserId(db)
  if (!admin) {
    throw new Error('尚未初始化管理员账号，请先在网页端注册后再使用项目管理工具。')
  }
  return admin
}

function resolveProject(rows: Awaited<ReturnType<typeof listProjects>>, ref?: string) {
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

async function resolveTask(db: Database, ownerId: string, ref: string, projectId?: string) {
  const trimmed = ref.trim()
  const match = TASK_NUMBER_RE.exec(trimmed)
  if (match) {
    const found = await findTask(db, ownerId, Number(match[1]), projectId)
    if (found) return found
  }
  const byId = await findTask(db, ownerId, trimmed, projectId)
  if (byId) return byId

  throw new Error(
    projectId
      ? `在当前项目中找不到任务「${trimmed}」（支持传 TASK-编号 或任务 UUID）。`
      : `找不到任务「${trimmed}」（支持传 TASK-编号 或任务 UUID）。`,
  )
}

async function resolveTaskIds(db: Database, ownerId: string, projectId: string, refs: string[]) {
  return Promise.all(refs.map(async (ref) => (await resolveTask(db, ownerId, ref, projectId)).id))
}

export function registerPlanMcpTools(server: McpServer, db: Database) {
  server.registerTool(
    'list_projects',
    {
      title: '列出全部项目',
      description: '列出项目管理中的所有项目及每个项目各状态的任务统计。',
      inputSchema: {},
    },
    async () => {
      try {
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
        const ownerId = await resolveOwnerId(db)
        const id = await saveProject(db, ownerId, { name, description })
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
        const ownerId = await resolveOwnerId(db)
        const target = resolveProject(await listProjects(db, ownerId), projectRef)
        const patch: { name?: string; description?: string } = {}
        if (name !== undefined) patch.name = name
        if (description !== undefined) patch.description = description
        if (Object.keys(patch).length === 0) {
          return errorContent('请至少提供 name 或 description 中的一项。')
        }
        await saveProject(db, ownerId, { id: target.id, ...patch })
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
        const ownerId = await resolveOwnerId(db)
        const target = resolveProject(await listProjects(db, ownerId), projectRef)
        await deleteProject(db, ownerId, target.id)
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
        const ownerId = await resolveOwnerId(db)
        const { projects, tasks } = await loadWorkspace(db, ownerId)
        const targetProject = projectRef ? resolveProject(projects, projectRef) : null
        const projectNameById = new Map(projects.map((p) => [p.id, p.name]))
        const taskNumberById = new Map(tasks.map((t) => [t.id, taskNumber(t)]))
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
              taskNumber(task),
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
              number: taskNumber(task),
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
        const ownerId = await resolveOwnerId(db)
        const target = await resolveTask(db, ownerId, taskRef)
        const { projects, tasks } = await loadWorkspace(db, ownerId)
        const full = tasks.find((t) => t.id === target.id)
        if (!full) return errorContent('任务不存在。')
        const projectName = projects.find((p) => p.id === full.projectId)?.name ?? ''
        const brief = (item: (typeof tasks)[number]) => ({
          number: taskNumber(item),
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
          number: taskNumber(full),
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
        const ownerId = await resolveOwnerId(db)
        const targetProject = resolveProject(await listProjects(db, ownerId), projectRef)

        const parentId = parentTask
          ? (await resolveTask(db, ownerId, parentTask, targetProject.id)).id
          : null
        const created = await saveTask(db, ownerId, {
          projectId: targetProject.id,
          title,
          description: description ? writeTaskDescription(description) : '',
          status,
          priority,
          dueDate: dueDate ?? null,
          tags,
          parentId,
          blockedByTaskIds: await resolveTaskIds(db, ownerId, targetProject.id, blockedBy),
          relatedTaskIds: await resolveTaskIds(db, ownerId, targetProject.id, relatedTo),
        })

        return jsonContent({
          ok: true,
          id: created.id,
          number: taskNumber(created),
          project: targetProject.name,
          title,
          status,
          priority,
          dueDate: dueDate ?? null,
          tags: [...new Set(tags)],
        })
      } catch (error) {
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
        const ownerId = await resolveOwnerId(db)
        const existing = await resolveTask(db, ownerId, taskRef)

        const patch: TaskPatch = {}
        if (title !== undefined) patch.title = title
        if (description !== undefined) patch.description = writeTaskDescription(description)
        if (status !== undefined) patch.status = status
        if (priority !== undefined) patch.priority = priority
        if (dueDate !== undefined) patch.dueDate = dueDate
        if (tags !== undefined) patch.tags = tags

        if (parentTask !== undefined) {
          if (parentTask === null) {
            patch.parentId = null
          } else {
            const parent = await resolveTask(db, ownerId, parentTask, existing.projectId)
            if (parent.id === existing.id) return errorContent('不能将任务设为自身的父任务。')
            patch.parentId = parent.id
          }
        }

        const blockerIds =
          blockedBy && (await resolveTaskIds(db, ownerId, existing.projectId, blockedBy))
        const relatedIds =
          relatedTo && (await resolveTaskIds(db, ownerId, existing.projectId, relatedTo))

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

        await saveTask(db, ownerId, {
          id: existing.id,
          projectId: existing.projectId,
          patch,
          relatedTaskIds: relatedIds,
          blockedByTaskIds: blockerIds,
        })

        return jsonContent({
          ok: true,
          id: existing.id,
          number: taskNumber(existing),
          title: patch.title ?? existing.title,
          status: patch.status ?? existing.status,
          priority: patch.priority ?? existing.priority,
          dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
        })
      } catch (error) {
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
        const ownerId = await resolveOwnerId(db)
        const target = await resolveTask(db, ownerId, taskRef)
        await deleteTask(db, ownerId, target.id)
        return jsonContent({
          ok: true,
          deletedTask: {
            id: target.id,
            number: taskNumber(target),
            title: target.title,
          },
        })
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '删除任务失败')
      }
    },
  )
}
