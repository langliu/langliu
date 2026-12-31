import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  FileText,
  Folder,
  GitBranch,
  Link2,
  Loader2,
  OctagonAlert,
  Pencil,
  Plus,
  Tag,
} from 'lucide-react'
import { type FormEvent, useMemo, useState } from 'react'

import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import { toast } from '~/components/ui/toast'
import { cn } from '~/lib/utils'

import { readTaskDescription } from '../description'
import type { Task } from '../functions'
import { taskNumber, statusLabels, type TaskPriority, type TaskStatus } from '../model'
import {
  describeDueDate,
  localIsoDate,
  nextMondayIsoDate,
  PlanSelect,
  priorityColors,
  priorityItems,
  statusColors,
  statusIcons,
  statusItems,
} from './plan-select'
import { TaskDescription } from './task-description'

export function TaskDetail({
  task,
  tasks,
  projectName,
  onClose,
  onOpen,
  onEdit,
  onAddChild,
  onStatusChange,
  onQuickPatch,
  onQuickAddChild,
  onSelectTag,
  onSelectProject,
}: {
  task: Task
  tasks: Task[]
  projectName?: string
  onClose: () => void
  onOpen: (task: Task) => void
  onEdit: () => void
  onAddChild: () => void
  onStatusChange: (task: Task, status: TaskStatus) => Promise<void>
  onQuickPatch: (
    task: Task,
    patch: { priority?: TaskPriority; dueDate?: string | null },
  ) => Promise<void>
  onQuickAddChild: (parent: Task, title: string) => Promise<void>
  onSelectTag?: (tag: string) => void
  onSelectProject?: (projectId: string) => void
}) {
  const [copied, setCopied] = useState(false)
  const [patching, setPatching] = useState(false)
  const [childTitle, setChildTitle] = useState('')
  const [addingChild, setAddingChild] = useState(false)

  const { parent, children, related, blockers, blocking, doneChildren, unfinishedBlockers } =
    useMemo(() => {
      const children = tasks.filter(({ parentId }) => parentId === task.id)
      function selected(ids: string[]) {
        if (!ids.length) return []
        const selectedIds = new Set(ids)
        return tasks.filter(({ id }) => selectedIds.has(id))
      }
      const blockers = selected(task.blockedByTaskIds)
      return {
        parent: task.parentId ? tasks.find(({ id }) => id === task.parentId) : undefined,
        children,
        doneChildren: children.filter(({ status }) => status === 'done').length,
        related: selected(task.relatedTaskIds),
        blockers,
        unfinishedBlockers: blockers.filter(({ status }) => status !== 'done'),
        blocking: selected(task.blockingTaskIds),
      }
    }, [tasks, task])
  const childProgress = children.length > 0 ? Math.round((doneChildren / children.length) * 100) : 0
  const blocked = task.status !== 'done' && unfinishedBlockers.length > 0
  const hasDescription = Boolean(readTaskDescription(task.description).text.trim())
  const dueInfo = task.dueDate ? describeDueDate(task.dueDate, task.status === 'done') : null
  const StatusIcon = statusIcons[task.status]

  async function copyNumber() {
    const code = taskNumber(task)
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      toast.add({ type: 'info', title: `已复制 ${code}` })
      setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.add({ type: 'error', title: '复制失败' })
    }
  }

  async function applyPatch(patch: { priority?: TaskPriority; dueDate?: string | null }) {
    if (patching) return
    setPatching(true)
    try {
      await onQuickPatch(task, patch)
    } finally {
      setPatching(false)
    }
  }

  async function submitChild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = childTitle.trim()
    if (!title || addingChild) return
    setAddingChild(true)
    try {
      await onQuickAddChild(task, title)
      setChildTitle('')
    } finally {
      setAddingChild(false)
    }
  }

  function taskLink(item: Task, options?: { showStatus?: boolean; toggleable?: boolean }) {
    const ItemIcon = statusIcons[item.status]
    const itemDone = item.status === 'done'
    return (
      <div
        key={item.id}
        className='group flex items-center gap-1 rounded-lg border border-transparent px-1.5 py-1 transition-colors hover:border-border/60 hover:bg-muted/45'
      >
        {options?.toggleable ? (
          <button
            type='button'
            aria-label={itemDone ? `将 ${item.title} 标为待办` : `将 ${item.title} 标为已完成`}
            title={itemDone ? '重新打开' : '标为已完成'}
            onClick={() => void onStatusChange(item, itemDone ? 'todo' : 'done')}
            className={cn(
              'flex size-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-muted',
              statusColors[item.status],
            )}
          >
            <ItemIcon className='size-4' aria-hidden='true' />
          </button>
        ) : (
          <ItemIcon
            className={cn('ml-1 size-3.5 shrink-0', statusColors[item.status])}
            aria-hidden='true'
          />
        )}
        <button
          type='button'
          className='flex min-w-0 flex-1 items-center gap-2 px-1 py-0.5 text-left text-sm'
          onClick={() => onOpen(item)}
        >
          <span className='shrink-0 font-mono text-xs text-muted-foreground'>
            {taskNumber(item)}
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              itemDone && 'text-muted-foreground line-through decoration-muted-foreground/50',
            )}
          >
            {item.title}
          </span>
          {options?.showStatus ? (
            <Badge
              variant='outline'
              className={cn('shrink-0 text-[11px]', statusColors[item.status])}
            >
              {statusLabels[item.status]}
            </Badge>
          ) : null}
          <ArrowUpRight
            className='size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground'
            aria-hidden='true'
          />
        </button>
      </div>
    )
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent className='gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl'>
        <SheetHeader className='gap-2 border-b border-border/80 p-5 pr-14'>
          <div className='flex flex-wrap items-center gap-2'>
            <SheetDescription className='flex flex-wrap items-center gap-1.5'>
              <button
                type='button'
                onClick={() => void copyNumber()}
                title='点击复制任务编号'
                className='inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/50 px-1.5 py-0.5 font-mono text-xs text-foreground/90 transition-colors hover:border-brand/40 hover:text-brand'
              >
                <span>{taskNumber(task)}</span>
                {copied ? (
                  <Check className='size-3 text-emerald-400' aria-hidden='true' />
                ) : (
                  <Copy className='size-3 opacity-60' aria-hidden='true' />
                )}
              </button>
              {projectName ? (
                onSelectProject ? (
                  <button
                    type='button'
                    onClick={() => {
                      onClose()
                      onSelectProject(task.projectId)
                    }}
                    className='inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
                  >
                    <Folder className='size-3' aria-hidden='true' />
                    <span>{projectName}</span>
                  </button>
                ) : (
                  <span className='inline-flex items-center gap-1 text-xs text-muted-foreground'>
                    <Folder className='size-3' aria-hidden='true' />
                    {projectName}
                  </span>
                )
              ) : null}
            </SheetDescription>
            <Button
              variant='outline'
              size='xs'
              className='ml-auto'
              aria-keyshortcuts='E'
              onClick={onEdit}
            >
              <Pencil />
              完整编辑
              <kbd
                aria-hidden='true'
                className='hidden rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground sm:inline'
              >
                E
              </kbd>
            </Button>
          </div>
          <SheetTitle
            className={cn(
              'text-xl leading-snug tracking-tight wrap-anywhere',
              task.status === 'done' &&
                'text-muted-foreground line-through decoration-muted-foreground/50',
            )}
          >
            {task.title}
          </SheetTitle>
        </SheetHeader>

        <div className='min-h-0 grow space-y-6 overflow-y-auto p-5'>
          {blocked ? (
            <div className='rounded-xl border border-amber-500/30 bg-amber-500/8 p-3'>
              <div className='flex items-center gap-2 text-xs font-medium text-amber-400'>
                <OctagonAlert className='size-3.5 shrink-0' aria-hidden='true' />
                <span>当前任务受阻，需先完成 {unfinishedBlockers.length} 项前置任务</span>
              </div>
              <div className='mt-2 flex flex-wrap gap-1.5'>
                {unfinishedBlockers.map((blocker) => (
                  <button
                    key={blocker.id}
                    type='button'
                    onClick={() => onOpen(blocker)}
                    className='inline-flex items-center gap-1 rounded-md border border-amber-500/25 bg-background/60 px-2 py-0.5 text-xs text-foreground transition-colors hover:border-amber-400/50 hover:bg-background'
                  >
                    <span className='font-mono text-[11px] text-amber-400'>
                      {taskNumber(blocker)}
                    </span>
                    <span className='max-w-44 truncate'>{blocker.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* 行内快速编辑属性面板 */}
          <section
            aria-label='任务属性'
            className='grid grid-cols-1 gap-3 rounded-xl border border-border/75 bg-muted/20 p-3.5 sm:grid-cols-2'
          >
            <div className='grid gap-1.5'>
              <span className='text-[11px] font-medium tracking-wide text-muted-foreground'>
                状态
              </span>
              <div className='flex items-center gap-2'>
                <StatusIcon
                  className={cn('size-4 shrink-0', statusColors[task.status])}
                  aria-hidden='true'
                />
                <PlanSelect<TaskStatus>
                  label='更改任务状态'
                  items={statusItems}
                  size='sm'
                  className={cn('w-full text-xs font-medium', statusColors[task.status])}
                  value={task.status}
                  onValueChange={(value) => {
                    if (value && value !== task.status) void onStatusChange(task, value)
                  }}
                />
              </div>
            </div>

            <div className='grid gap-1.5'>
              <span className='text-[11px] font-medium tracking-wide text-muted-foreground'>
                优先级
              </span>
              <PlanSelect<TaskPriority>
                label='更改任务优先级'
                items={priorityItems}
                size='sm'
                disabled={patching}
                className={cn('w-full text-xs font-medium', priorityColors[task.priority])}
                value={task.priority}
                onValueChange={(value) => {
                  if (value && value !== task.priority) void applyPatch({ priority: value })
                }}
              />
            </div>

            <div className='grid gap-1.5 sm:col-span-2'>
              <div className='flex items-center justify-between gap-2'>
                <span className='text-[11px] font-medium tracking-wide text-muted-foreground'>
                  截止日期
                </span>
                {dueInfo ? (
                  <span
                    className={cn(
                      'text-[11px] font-medium',
                      dueInfo.tone === 'overdue' && 'text-red-400',
                      dueInfo.tone === 'soon' && 'text-amber-400',
                      dueInfo.tone === 'normal' && 'text-muted-foreground',
                      dueInfo.tone === 'done' && 'text-emerald-400',
                    )}
                  >
                    {dueInfo.label}
                  </span>
                ) : null}
              </div>
              <div className='flex flex-wrap items-center gap-1.5'>
                <div className='relative min-w-36 flex-1'>
                  <CalendarDays
                    className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
                    aria-hidden='true'
                  />
                  <Input
                    type='date'
                    aria-label='修改截止日期'
                    disabled={patching}
                    className='h-8 pl-8 text-xs tabular-nums'
                    value={task.dueDate ?? ''}
                    onChange={(event) => void applyPatch({ dueDate: event.target.value || null })}
                  />
                </div>
                {[
                  { label: '今天', value: localIsoDate(0) },
                  { label: '明天', value: localIsoDate(1) },
                  { label: '下周一', value: nextMondayIsoDate() },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type='button'
                    disabled={patching}
                    onClick={() => void applyPatch({ dueDate: preset.value })}
                    className={cn(
                      'h-8 rounded-md border px-2 text-xs transition-colors disabled:opacity-50',
                      task.dueDate === preset.value
                        ? 'border-brand/40 bg-brand/15 text-brand'
                        : 'border-border/70 bg-background/60 text-muted-foreground hover:border-border hover:text-foreground',
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
                {task.dueDate ? (
                  <Button
                    type='button'
                    size='xs'
                    variant='ghost'
                    disabled={patching}
                    className='h-8 text-muted-foreground'
                    onClick={() => void applyPatch({ dueDate: null })}
                  >
                    清除
                  </Button>
                ) : null}
              </div>
            </div>
          </section>

          {/* 描述 */}
          <section aria-label='描述'>
            <div className='mb-2 flex items-center justify-between gap-2'>
              <h3 className='flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground'>
                <FileText className='size-3.5' aria-hidden='true' />
                描述
              </h3>
            </div>
            {hasDescription ? (
              <div className='rounded-xl border border-border/60 bg-card/50 p-3.5'>
                <TaskDescription value={task.description} />
              </div>
            ) : (
              <button
                type='button'
                onClick={onEdit}
                className='flex w-full items-center justify-between rounded-xl border border-dashed border-border/70 bg-muted/15 px-3.5 py-3 text-left text-sm text-muted-foreground transition-colors hover:border-brand/40 hover:bg-muted/30 hover:text-foreground'
              >
                <span>暂无描述，点击补充任务详情或粘贴截图…</span>
                <Pencil className='size-3.5 opacity-60' aria-hidden='true' />
              </button>
            )}
          </section>

          {/* 标签 */}
          <section aria-label='标签'>
            <h3 className='mb-2 flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground'>
              <Tag className='size-3.5' aria-hidden='true' />
              标签
            </h3>
            <div className='flex flex-wrap gap-1.5'>
              {task.tags.length ? (
                task.tags.map((tag) =>
                  onSelectTag ? (
                    <button
                      key={tag}
                      type='button'
                      title={`按标签「${tag}」筛选`}
                      onClick={() => {
                        onSelectTag(tag)
                        onClose()
                      }}
                      className='inline-flex items-center rounded-md border border-border/70 bg-secondary/70 px-2 py-0.5 text-xs text-secondary-foreground transition-colors hover:border-brand/40 hover:bg-brand/15 hover:text-brand'
                    >
                      # {tag}
                    </button>
                  ) : (
                    <Badge key={tag} variant='secondary'>
                      {tag}
                    </Badge>
                  ),
                )
              ) : (
                <span className='text-xs text-muted-foreground'>暂无标签</span>
              )}
            </div>
          </section>

          {/* 父/子任务 */}
          <section aria-label={parent ? '父任务' : '子任务'}>
            <div className='mb-2 flex items-center justify-between gap-2'>
              <h3 className='flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground'>
                <GitBranch className='size-3.5' aria-hidden='true' />
                {parent
                  ? '父任务'
                  : `子任务${children.length ? ` · ${doneChildren}/${children.length}` : ''}`}
              </h3>
              {!parent ? (
                <Button
                  variant='ghost'
                  size='xs'
                  className='text-muted-foreground'
                  onClick={onAddChild}
                >
                  <Plus />
                  完整表单
                </Button>
              ) : null}
            </div>
            {!parent && children.length > 0 ? (
              <div className='mb-2.5 flex items-center gap-2'>
                <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-muted'>
                  <div
                    className='h-full rounded-full bg-gradient-to-r from-brand to-emerald-400 transition-all duration-300'
                    style={{ width: `${childProgress}%` }}
                  />
                </div>
                <span className='text-[11px] text-muted-foreground tabular-nums'>
                  {childProgress}%
                </span>
              </div>
            ) : null}
            {parent ? (
              <div className='rounded-xl border border-border/60 bg-card/40 p-1'>
                {taskLink(parent, { showStatus: true })}
              </div>
            ) : (
              <div className='space-y-1.5'>
                {children.length > 0 ? (
                  <div className='space-y-0.5 rounded-xl border border-border/60 bg-card/40 p-1'>
                    {children.map((child) => taskLink(child, { toggleable: true }))}
                  </div>
                ) : null}
                <form onSubmit={(event) => void submitChild(event)} className='flex gap-1.5'>
                  <Input
                    value={childTitle}
                    onChange={(event) => setChildTitle(event.target.value)}
                    disabled={addingChild}
                    placeholder='输入子任务标题，按回车快速添加…'
                    maxLength={200}
                    className='h-8 text-xs'
                  />
                  <Button
                    type='submit'
                    size='sm'
                    variant='secondary'
                    disabled={addingChild || !childTitle.trim()}
                    className='h-8 shrink-0 px-2.5 text-xs'
                  >
                    {addingChild ? (
                      <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
                    ) : (
                      <Plus className='size-3.5' aria-hidden='true' />
                    )}
                    添加
                  </Button>
                </form>
              </div>
            )}
          </section>

          {/* 阻塞依赖 */}
          <section aria-label='阻塞依赖'>
            <h3 className='mb-2 flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground'>
              <OctagonAlert className='size-3.5' aria-hidden='true' />
              阻塞依赖
            </h3>
            {blockers.length || blocking.length ? (
              <div className='space-y-3 rounded-xl border border-border/60 bg-card/40 p-2.5'>
                {blockers.length ? (
                  <div>
                    <h4 className='mb-1 px-1 text-[11px] font-medium text-muted-foreground'>
                      被阻塞于
                    </h4>
                    <div className='space-y-0.5'>
                      {blockers.map((item) => taskLink(item, { showStatus: true }))}
                    </div>
                  </div>
                ) : null}
                {blocking.length ? (
                  <div>
                    <h4 className='mb-1 px-1 text-[11px] font-medium text-muted-foreground'>
                      阻塞了
                    </h4>
                    <div className='space-y-0.5'>
                      {blocking.map((item) => taskLink(item, { showStatus: true }))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className='text-xs text-muted-foreground'>暂无阻塞依赖</p>
            )}
          </section>

          {/* 关联任务 */}
          <section aria-label='关联任务'>
            <h3 className='mb-2 flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground'>
              <Link2 className='size-3.5' aria-hidden='true' />
              关联任务
            </h3>
            {related.length ? (
              <div className='space-y-0.5 rounded-xl border border-border/60 bg-card/40 p-1'>
                {related.map((item) => taskLink(item, { showStatus: true }))}
              </div>
            ) : (
              <p className='text-xs text-muted-foreground'>暂无关联任务</p>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  )
}
