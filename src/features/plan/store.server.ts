import {
  planProject,
  planTask,
  planTaskDependency,
  planTaskRelation,
  planTaskSequence,
} from '@schema'
import { and, asc, desc, eq, getTableColumns, inArray, or, sql } from 'drizzle-orm'

import type { Database } from '~/lib/db.server'

function ownedProjects(db: Database, ownerId: string) {
  return db.select({ id: planProject.id }).from(planProject).where(eq(planProject.ownerId, ownerId))
}

function requireRow<T extends { id: string }>(rows: T[]): T {
  if (!rows.length) throw new Error('记录不存在或无权访问')
  return rows[0]
}

export function listProjects(db: Database, ownerId: string) {
  const { ownerId: ownerColumn, ...fields } = getTableColumns(planProject)
  return db
    .select(fields)
    .from(planProject)
    .where(eq(ownerColumn, ownerId))
    .orderBy(asc(planProject.name), asc(planProject.id))
}

export async function findTask(
  db: Database,
  ownerId: string,
  ref: number | string,
  projectId?: string,
) {
  const [task] = await db
    .select({
      id: planTask.id,
      number: planTask.number,
      projectId: planTask.projectId,
      title: planTask.title,
      status: planTask.status,
      priority: planTask.priority,
      dueDate: planTask.dueDate,
    })
    .from(planTask)
    .where(
      and(
        inArray(planTask.projectId, ownedProjects(db, ownerId)),
        projectId ? eq(planTask.projectId, projectId) : undefined,
        typeof ref === 'number' ? eq(planTask.number, ref) : eq(planTask.id, ref),
      ),
    )
    .limit(1)
  return task
}

export async function loadWorkspace(db: Database, ownerId: string) {
  const { createdAt, ...taskFields } = getTableColumns(planTask)
  const owned = ownedProjects(db, ownerId)
  const [projects, tasks, relations, dependencies] = await db.batch([
    listProjects(db, ownerId),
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
}

type ProjectFields = Pick<typeof planProject.$inferInsert, 'name' | 'description'>
type ProjectInput = ({ id?: undefined } & ProjectFields) | ({ id: string } & Partial<ProjectFields>)

export async function saveProject(db: Database, ownerId: string, input: ProjectInput) {
  if (input.id !== undefined) {
    const { id, ...fields } = input
    requireRow(
      await db
        .update(planProject)
        .set(fields)
        .where(and(eq(planProject.id, id), eq(planProject.ownerId, ownerId)))
        .returning({ id: planProject.id }),
    )
    return id
  }
  const projectId = crypto.randomUUID()
  await db
    .insert(planProject)
    .values({ name: input.name, description: input.description, id: projectId, ownerId })
  return projectId
}

type TaskFields = Pick<
  typeof planTask.$inferInsert,
  'title' | 'description' | 'status' | 'priority' | 'tags' | 'parentId' | 'dueDate'
>
export type TaskPatch = Partial<TaskFields>
type TaskInput = {
  projectId: string
  relatedTaskIds?: string[]
  blockedByTaskIds?: string[]
} & (({ id?: string } & TaskFields) | { id: string; patch: TaskPatch })

/** 网页整表单与 MCP 局部更新共用写入规则。关联字段缺省时保留原值，空数组则清空。 */
export async function saveTask(db: Database, ownerId: string, input: TaskInput) {
  const { id, projectId: targetId, relatedTaskIds, blockedByTaskIds, ...changes } = input
  const partial = 'patch' in changes
  const { tags, parentId, ...fields } = partial ? changes.patch : changes
  const projects = ownedProjects(db, ownerId)
  const targetProject = db
    .select({ id: planProject.id })
    .from(planProject)
    .where(and(eq(planProject.id, targetId), eq(planProject.ownerId, ownerId)))
  const [target] = await targetProject
  if (!target) throw new Error('项目不存在或无权访问')
  // 在写入批次内再次限定目标项目的归属。
  const projectId = sql<string>`(${targetProject})`
  const taskId = id ?? crypto.randomUUID()
  const identity = { id: planTask.id, number: planTask.number }
  const related = [...new Set(relatedTaskIds)]
  const blockers = [...new Set(blockedByTaskIds)]
  if (parentId === taskId || related.includes(taskId) || blockers.includes(taskId)) {
    throw new Error('不能关联任务自身')
  }
  const links = parentId ? [parentId, ...related] : related
  const endpoints = [...new Set([...links, ...blockers])]
  if (endpoints.length > 0) {
    const eligible = await db
      .select({ id: planTask.id, parentId: planTask.parentId })
      .from(planTask)
      .where(and(eq(planTask.projectId, targetId), inArray(planTask.id, endpoints)))
    if (eligible.length !== endpoints.length) throw new Error('只能关联当前项目中的任务')
    if (parentId && eligible.find((task) => task.id === parentId)?.parentId) {
      throw new Error('父任务本身已是子任务，只支持两级父子结构。')
    }
  }
  if (parentId && id) {
    const [child] = await db
      .select({ id: planTask.id })
      .from(planTask)
      .where(and(eq(planTask.parentId, id), eq(planTask.projectId, targetId)))
      .limit(1)
    if (child) throw new Error('当前任务已有子任务，不能再设置父任务。')
  }
  const values = {
    ...fields,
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
  if (partial || id !== undefined) {
    // 局部编辑只校验当前项目，不能将并发移动过的任务写回旧项目。
    const scope = and(
      eq(planTask.id, taskId),
      inArray(planTask.projectId, projects),
      partial || links.length > 0 ? eq(planTask.projectId, targetId) : undefined,
    )
    // 只改关联时不对任务本身发空 UPDATE。
    const update =
      partial && Object.keys(changes.patch).length === 0
        ? db.select(identity).from(planTask).where(scope)
        : db
            .update(planTask)
            .set(partial ? values : { ...values, projectId })
            .where(scope)
            .returning(identity)
    const clears = []
    if (relatedTaskIds !== undefined) {
      clears.push(
        db
          .delete(planTaskRelation)
          .where(
            and(
              eq(planTaskRelation.projectId, projectId),
              or(eq(planTaskRelation.taskAId, taskId), eq(planTaskRelation.taskBId, taskId)),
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
              eq(planTaskDependency.blockedTaskId, taskId),
            ),
          ),
      )
    }
    if (clears.length) {
      try {
        const [updated] = await db.batch([update, ...clears, ...additions])
        return requireRow(updated)
      } catch (error) {
        for (let cause = error; cause instanceof Error; cause = cause.cause) {
          if (cause.message.includes('plan_task_dependency_cycle')) {
            throw new Error('不能添加此前置任务：它会形成循环依赖。')
          }
        }
        throw error
      }
    }
    return requireRow(await update)
  }
  const sequenceId = eq(planTaskSequence.id, 'task')
  const [, created] = await db.batch([
    db
      .update(planTaskSequence)
      .set({ lastNumber: sql`${planTaskSequence.lastNumber} + 1` })
      .where(sequenceId),
    db
      .insert(planTask)
      .values({
        ...values,
        projectId,
        title: changes.title,
        id: taskId,
        createdAt: Date.now(),
        number: sql`(${db.select({ number: planTaskSequence.lastNumber }).from(planTaskSequence).where(sequenceId)})`,
      })
      .returning(identity),
    ...additions,
  ])
  return requireRow(created)
}

export async function patchTask(
  db: Database,
  ownerId: string,
  id: string,
  fields: Pick<TaskPatch, 'status' | 'priority' | 'dueDate'>,
) {
  const patch: Partial<typeof planTask.$inferInsert> = {}
  if (fields.status !== undefined) patch.status = fields.status
  if (fields.priority !== undefined) patch.priority = fields.priority
  if (fields.dueDate !== undefined) patch.dueDate = fields.dueDate
  if (Object.keys(patch).length === 0) return
  requireRow(
    await db
      .update(planTask)
      .set(patch)
      .where(and(eq(planTask.id, id), inArray(planTask.projectId, ownedProjects(db, ownerId))))
      .returning({ id: planTask.id }),
  )
}

export async function deleteTask(db: Database, ownerId: string, id: string) {
  requireRow(
    await db
      .delete(planTask)
      .where(and(eq(planTask.id, id), inArray(planTask.projectId, ownedProjects(db, ownerId))))
      .returning({ id: planTask.id }),
  )
}

export async function deleteProject(db: Database, ownerId: string, id: string) {
  requireRow(
    await db
      .delete(planProject)
      .where(and(eq(planProject.id, id), eq(planProject.ownerId, ownerId)))
      .returning({ id: planProject.id }),
  )
}
