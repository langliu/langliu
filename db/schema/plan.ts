import { sql } from 'drizzle-orm'
import {
  type AnySQLiteColumn,
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

import { taskPriorities, taskStatuses } from '../../src/features/plan/model'
import { user } from './auth'

export const planProject = sqliteTable(
  'plan_project',
  {
    id: text('id').primaryKey().notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
  },
  (table) => [index('plan_project_owner_idx').on(table.ownerId)],
)

export const planTask = sqliteTable(
  'plan_task',
  {
    id: text('id').primaryKey().notNull(),
    projectId: text('project_id')
      .notNull()
      .references(() => planProject.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status', { enum: taskStatuses }).notNull().default('todo'),
    priority: text('priority', { enum: taskPriorities }).notNull().default('none'),
    dueDate: text('due_date'),
    createdAt: integer('created_at').notNull(),
    number: integer('number').notNull(),
    tags: text('tags', { mode: 'json' }).$type<string[]>().notNull().default([]),
    parentId: text('parent_id').references((): AnySQLiteColumn => planTask.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('plan_task_project_id_idx').on(table.projectId, table.id),
    uniqueIndex('plan_task_number_idx').on(table.number),
    index('plan_task_parent_idx').on(table.parentId),
    check('plan_task_number_check', sql`${table.number} > 0`),
    check(
      'plan_task_status_check',
      sql`${table.status} IN ('backlog', 'todo', 'in_progress', 'done')`,
    ),
    check(
      'plan_task_priority_check',
      sql`${table.priority} IN ('none', 'low', 'medium', 'high', 'urgent')`,
    ),
  ],
)

export const planTaskSequence = sqliteTable(
  'plan_task_sequence',
  {
    id: text('id').primaryKey().notNull(),
    lastNumber: integer('last_number').notNull(),
  },
  (table) => [check('plan_task_sequence_singleton_check', sql`${table.id} = 'task'`)],
)

export const planTaskRelation = sqliteTable(
  'plan_task_relation',
  {
    id: text('id').primaryKey().notNull(),
    projectId: text('project_id').notNull(),
    taskAId: text('task_a_id').notNull(),
    taskBId: text('task_b_id').notNull(),
  },
  (table) => [
    uniqueIndex('plan_task_relation_pair_idx').on(table.taskAId, table.taskBId),
    index('plan_task_relation_b_idx').on(table.taskBId),
    index('plan_task_relation_project_idx').on(table.projectId),
    check('plan_task_relation_order_check', sql`${table.taskAId} < ${table.taskBId}`),
    foreignKey({
      name: 'plan_task_relation_a_fk',
      columns: [table.projectId, table.taskAId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'plan_task_relation_b_fk',
      columns: [table.projectId, table.taskBId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
  ],
)

export const planTaskDependency = sqliteTable(
  'plan_task_dependency',
  {
    id: text('id').primaryKey().notNull(),
    projectId: text('project_id').notNull(),
    blockerTaskId: text('blocker_task_id').notNull(),
    blockedTaskId: text('blocked_task_id').notNull(),
  },
  (table) => [
    uniqueIndex('plan_task_dependency_pair_idx').on(
      table.projectId,
      table.blockerTaskId,
      table.blockedTaskId,
    ),
    index('plan_task_dependency_blocked_idx').on(table.projectId, table.blockedTaskId),
    check('plan_task_dependency_self_check', sql`${table.blockerTaskId} <> ${table.blockedTaskId}`),
    foreignKey({
      name: 'plan_task_dependency_blocker_fk',
      columns: [table.projectId, table.blockerTaskId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'plan_task_dependency_blocked_fk',
      columns: [table.projectId, table.blockedTaskId],
      foreignColumns: [planTask.projectId, planTask.id],
    }).onDelete('cascade'),
  ],
)
