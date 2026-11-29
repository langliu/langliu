import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, getTableColumns, inArray, or, sql } from 'drizzle-orm'
import { z } from 'zod'

import { readTaskDescription, taskDescriptionLimit } from './plan-description'
import {
  planImageContentType,
  planImageExtension,
  planImageMaxBytes,
  planImageObjectKey,
} from './plan-image'
import { taskPriorities, taskStatuses } from './plan-model'
import {
  planProject,
  planTask,
  planTaskDependency,
  planTaskRelation,
  planTaskSequence,
} from './schema'

const planAccess = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const [{ getRequestHeaders }, { getAuth }, { getDb }] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('./auth'),
    import('./db'),
  ])
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() })
  if (!session) throw new Error('请先登录')
  return next({ context: { ownerId: session.user.id, db: getDb() } })
})

export const uploadPlanImage = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator((data: FormData) => {
    const file = data instanceof FormData ? data.get('file') : null
    if (!(file instanceof File) || !file.size || file.size > planImageMaxBytes) {
      throw new Error('请选择不超过 5 MB 的图片。')
    }
    return data
  })
  .handler(async ({ data, context }) => {
    const file = data.get('file') as File
    const ext = await planImageExtension(file)
    if (!ext) throw new Error('图片只支持 PNG、JPEG、WebP 或 GIF。')
    const { getCoverBucket } = await import('./covers')
    const bucket = getCoverBucket()
    if (!bucket) throw new Error('图片存储未配置。')
    const key = `${crypto.randomUUID()}.${ext}`
    await bucket.put(planImageObjectKey(context.ownerId, key), file, {
      httpMetadata: { contentType: planImageContentType(key) },
    })
    return { url: `/plan-images/${key}` }
  })

type PlanDb = ReturnType<typeof import('./db').getDb>
const id = z.uuid()
const idInput = z.object({ id })
const description = z.string().trim().max(2000)
const status = z.enum(taskStatuses)
const priority = z.enum(taskPriorities)

function ownedProjects(db: PlanDb, ownerId: string) {
  return db.select({ id: planProject.id }).from(planProject).where(eq(planProject.ownerId, ownerId))
}

function assertFound(rows: { id: string }[]) {
  if (!rows.length) throw new Error('记录不存在或无权访问')
}

export const listPlan = createServerFn({ method: 'GET' })
  .middleware([planAccess])
  .handler(async ({ context: { db, ownerId } }) => {
    const { ownerId: ownerColumn, ...projectFields } = getTableColumns(planProject)
    const { createdAt, ...taskFields } = getTableColumns(planTask)
    const owned = ownedProjects(db, ownerId)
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
        .orderBy(desc(createdAt), asc(planTask.id)),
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
  })

export const saveProject = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator(z.object({ id: id.optional(), name: z.string().trim().min(1).max(100), description }))
  .handler(async ({ data: { id, ...fields }, context: { db, ownerId } }) => {
    if (id) {
      assertFound(
        await db
          .update(planProject)
          .set(fields)
          .where(and(eq(planProject.id, id), eq(planProject.ownerId, ownerId)))
          .returning({ id: planProject.id }),
      )
      return id
    }
    const projectId = crypto.randomUUID()
    await db.insert(planProject).values({ ...fields, id: projectId, ownerId })
    return projectId
  })

export const saveTask = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator(
    z.object({
      id: id.optional(),
      projectId: id,
      title: z.string().trim().min(1).max(200),
      description: z
        .string()
        .trim()
        .refine(
          (value) => readTaskDescription(value).text.length <= taskDescriptionLimit,
          `任务描述不能超过 ${taskDescriptionLimit} 字符（含格式）。`,
        ),
      status,
      priority,
      dueDate: z.iso.date().nullable(),
      tags: z.array(z.string().trim().max(32)).max(20).optional(),
      parentId: id.nullable().optional(),
      relatedTaskIds: z.array(id).max(20).optional(),
      blockedByTaskIds: z.array(id).max(20).optional(),
    }),
  )
  .handler(
    async ({
      data: { id, tags, relatedTaskIds, blockedByTaskIds, parentId, ...fields },
      context: { db, ownerId },
    }) => {
      const projects = ownedProjects(db, ownerId)
      const targetProject = db
        .select({ id: planProject.id })
        .from(planProject)
        .where(and(eq(planProject.id, fields.projectId), eq(planProject.ownerId, ownerId)))
      const [target] = await targetProject
      if (!target) throw new Error('项目不存在或无权访问')
      // Keep the destination owner-scoped inside the write batch as well.
      const projectId = sql<string>`(${targetProject})`
      const taskId = id ?? crypto.randomUUID()
      const related = [...new Set(relatedTaskIds)]
      const blockers = [...new Set(blockedByTaskIds)]
      if (parentId === taskId || related.includes(taskId) || blockers.includes(taskId)) {
        throw new Error('不能关联任务自身')
      }
      const links = parentId ? [parentId, ...related] : related
      const endpoints = [...new Set([...links, ...blockers])]
      if (endpoints.length > 0) {
        const eligible = await db
          .select({ id: planTask.id })
          .from(planTask)
          .where(and(eq(planTask.projectId, fields.projectId), inArray(planTask.id, endpoints)))
        if (eligible.length !== endpoints.length) throw new Error('只能关联当前项目中的任务')
      }
      const values = {
        ...fields,
        projectId,
        tags: tags && [...new Set(tags.filter(Boolean))],
        parentId,
      }
      const additions = [
        ...related.map((other) =>
          db.insert(planTaskRelation).values({
            id: crypto.randomUUID(),
            projectId,
            taskAId: taskId < other ? taskId : other,
            taskBId: taskId < other ? other : taskId,
          }),
        ),
        ...blockers.map((blockerTaskId) =>
          db.insert(planTaskDependency).values({
            id: crypto.randomUUID(),
            projectId,
            blockerTaskId,
            blockedTaskId: taskId,
          }),
        ),
      ]
      if (id) {
        const update = db
          .update(planTask)
          .set(values)
          .where(
            and(
              eq(planTask.id, id),
              inArray(planTask.projectId, projects),
              links.length > 0 ? eq(planTask.projectId, fields.projectId) : undefined,
            ),
          )
          .returning({ id: planTask.id })
        const clears = []
        if (relatedTaskIds !== undefined) {
          clears.push(
            db
              .delete(planTaskRelation)
              .where(
                and(
                  eq(planTaskRelation.projectId, projectId),
                  or(eq(planTaskRelation.taskAId, id), eq(planTaskRelation.taskBId, id)),
                ),
              ),
          )
        }
        if (blockedByTaskIds !== undefined) {
          clears.push(
            db
              .delete(planTaskDependency)
              .where(
                and(
                  eq(planTaskDependency.projectId, projectId),
                  eq(planTaskDependency.blockedTaskId, id),
                ),
              ),
          )
        }
        if (clears.length) {
          try {
            const [updated] = await db.batch([update, ...clears, ...additions])
            assertFound(updated)
          } catch (error) {
            for (let cause = error; cause instanceof Error; cause = cause.cause) {
              if (cause.message.includes('plan_task_dependency_cycle')) {
                throw new Error('不能添加此前置任务：它会形成循环依赖。')
              }
            }
            throw error
          }
        } else {
          assertFound(await update)
        }
        return id
      }
      const sequenceId = eq(planTaskSequence.id, 'task')
      await db.batch([
        db
          .update(planTaskSequence)
          .set({ lastNumber: sql`${planTaskSequence.lastNumber} + 1` })
          .where(sequenceId),
        db.insert(planTask).values({
          ...values,
          id: taskId,
          createdAt: Date.now(),
          number: sql`(${db.select({ number: planTaskSequence.lastNumber }).from(planTaskSequence).where(sequenceId)})`,
        }),
        ...additions,
      ])
      return taskId
    },
  )

export const setTaskStatus = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator(idInput.extend({ status }))
  .handler(async ({ data, context: { db, ownerId } }) => {
    assertFound(
      await db
        .update(planTask)
        .set({ status: data.status })
        .where(
          and(eq(planTask.id, data.id), inArray(planTask.projectId, ownedProjects(db, ownerId))),
        )
        .returning({ id: planTask.id }),
    )
  })

/** 局部更新任务属性（用于详情抽屉内的行内快速编辑，避免覆盖其它字段）。 */
export const patchTask = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator(
    idInput.extend({
      status: status.optional(),
      priority: priority.optional(),
      dueDate: z.iso.date().nullable().optional(),
    }),
  )
  .handler(async ({ data: { id, ...fields }, context: { db, ownerId } }) => {
    const patch: Partial<typeof planTask.$inferInsert> = {}
    if (fields.status !== undefined) patch.status = fields.status
    if (fields.priority !== undefined) patch.priority = fields.priority
    if (fields.dueDate !== undefined) patch.dueDate = fields.dueDate
    if (Object.keys(patch).length === 0) return
    assertFound(
      await db
        .update(planTask)
        .set(patch)
        .where(and(eq(planTask.id, id), inArray(planTask.projectId, ownedProjects(db, ownerId))))
        .returning({ id: planTask.id }),
    )
  })

export const deleteTask = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator(idInput)
  .handler(async ({ data, context: { db, ownerId } }) => {
    assertFound(
      await db
        .delete(planTask)
        .where(
          and(eq(planTask.id, data.id), inArray(planTask.projectId, ownedProjects(db, ownerId))),
        )
        .returning({ id: planTask.id }),
    )
  })

export const deleteProject = createServerFn({ method: 'POST' })
  .middleware([planAccess])
  .validator(idInput)
  .handler(async ({ data, context: { db, ownerId } }) => {
    assertFound(
      await db
        .delete(planProject)
        .where(and(eq(planProject.id, data.id), eq(planProject.ownerId, ownerId)))
        .returning({ id: planProject.id }),
    )
  })
