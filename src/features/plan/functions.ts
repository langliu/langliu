import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'

import { readTaskDescription, taskDescriptionLimit } from './description'
import {
  planImageContentType,
  planImageExtension,
  planImageMaxBytes,
  planImageObjectKey,
} from './images'
import { taskPriorities, taskStatuses } from './model'

export const uploadPlanImage = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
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
    const { getImageBucket } = await import('~/lib/storage.server')
    const bucket = getImageBucket()
    if (!bucket) throw new Error('图片存储未配置。')
    const key = `${crypto.randomUUID()}.${ext}`
    await bucket.put(planImageObjectKey(context.ownerId, key), file, {
      httpMetadata: { contentType: planImageContentType(key) },
    })
    return { url: `/plan-images/${key}` }
  })

const id = z.uuid()
const idInput = z.object({ id })
const description = z.string().trim().max(2000)
const status = z.enum(taskStatuses)
const priority = z.enum(taskPriorities)

export const listPlan = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context: { db, ownerId } }) => {
    const { loadWorkspace } = await import('./store.server')
    return loadWorkspace(db, ownerId)
  })

export type WorkspaceData = Awaited<ReturnType<typeof listPlan>>
export type Project = WorkspaceData['projects'][number]
export type Task = WorkspaceData['tasks'][number]

export const saveProject = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ id: id.optional(), name: z.string().trim().min(1).max(100), description }))
  .handler(async ({ data, context: { db, ownerId } }) => {
    const { saveProject } = await import('./store.server')
    return saveProject(db, ownerId, data)
  })

export const saveTask = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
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
  .handler(async ({ data, context: { db, ownerId } }) => {
    const { saveTask } = await import('./store.server')
    const task = await saveTask(db, ownerId, data)
    return task.id
  })

export const setTaskStatus = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(idInput.extend({ status }))
  .handler(async ({ data, context: { db, ownerId } }) => {
    const { patchTask } = await import('./store.server')
    await patchTask(db, ownerId, data.id, { status: data.status })
  })

/** 局部更新任务属性（用于详情抽屉内的行内快速编辑，避免覆盖其它字段）。 */
export const patchTask = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(
    idInput.extend({
      status: status.optional(),
      priority: priority.optional(),
      dueDate: z.iso.date().nullable().optional(),
    }),
  )
  .handler(async ({ data: { id, ...fields }, context: { db, ownerId } }) => {
    const { patchTask } = await import('./store.server')
    await patchTask(db, ownerId, id, fields)
  })

export const deleteTask = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ data, context: { db, ownerId } }) => {
    const { deleteTask } = await import('./store.server')
    await deleteTask(db, ownerId, data.id)
  })

export const deleteProject = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(idInput)
  .handler(async ({ data, context: { db, ownerId } }) => {
    const { deleteProject } = await import('./store.server')
    await deleteProject(db, ownerId, data.id)
  })
