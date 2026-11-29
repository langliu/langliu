import { useServerFn } from '@tanstack/react-start'
import { CalendarDays, ChevronDown, GitBranch, Loader2, Tag, X } from 'lucide-react'
import {
  type FormEvent,
  type ReactNode,
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react'

import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import { Textarea } from '~/components/ui/textarea'
import { toast } from '~/components/ui/toast'
import { deleteProject, deleteTask, listPlan, saveProject, saveTask } from '~/lib/plan'
import { readTaskDescription, taskDescriptionLimit } from '~/lib/plan-description'
import type { TaskPriority, TaskStatus } from '~/lib/plan-model'
import { cn } from '~/lib/utils'

import {
  localIsoDate,
  nextMondayIsoDate,
  PlanSelect,
  priorityItems,
  statusItems,
} from './plan-select'
import { taskNumber } from './task-detail'

const TaskDescriptionEditor = lazy(() =>
  import('./task-description-editor').then(({ TaskDescriptionEditor }) => ({
    default: TaskDescriptionEditor,
  })),
)

export type WorkspaceData = Awaited<ReturnType<typeof listPlan>>
export type Project = WorkspaceData['projects'][number]
export type Task = WorkspaceData['tasks'][number]
export type EditorState =
  | { kind: 'project'; project?: Project }
  | {
      kind: 'task'
      task?: Task
      projectId: string
      status?: TaskStatus
      parentId?: string
      initialTitle?: string
    }

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className='grid gap-2'>
      <div className='flex items-baseline justify-between gap-2'>
        <Label htmlFor={id}>{label}</Label>
        {hint ? <span className='text-xs text-muted-foreground'>{hint}</span> : null}
      </div>
      {children}
    </div>
  )
}

function taskItem(task: Task) {
  return { value: task.id, label: `${taskNumber(task)} · ${task.title}` }
}

function TaskReferences({
  id,
  label,
  prompt,
  tasks,
  selected,
  onChange,
  disabled,
}: {
  id: string
  label: string
  prompt: string
  tasks: Task[]
  selected: string[]
  onChange: (ids: string[]) => void
  disabled: boolean
}) {
  return (
    <Field id={id} label={label}>
      <PlanSelect<string>
        triggerId={id}
        className='w-full min-w-0'
        items={[
          { value: 'none', label: prompt },
          ...tasks.filter((task) => !selected.includes(task.id)).map(taskItem),
        ]}
        value='none'
        onValueChange={(value) => {
          if (value && value !== 'none') onChange([...selected, value])
        }}
        disabled={disabled}
      />
      {selected.length > 0 ? (
        <div className='flex flex-wrap gap-1.5'>
          {tasks
            .filter((task) => selected.includes(task.id))
            .map((task) => (
              <Badge
                key={task.id}
                variant='secondary'
                className='h-auto max-w-full gap-1 py-0.5 pr-1 pl-2 whitespace-normal'
              >
                <span className='min-w-0 wrap-anywhere'>{taskItem(task).label}</span>
                <Button
                  type='button'
                  size='icon-xs'
                  variant='ghost'
                  disabled={disabled}
                  aria-label={`从${label}移除 ${taskNumber(task)}`}
                  onClick={() => onChange(selected.filter((itemId) => itemId !== task.id))}
                >
                  <X />
                </Button>
              </Badge>
            ))}
        </div>
      ) : null}
    </Field>
  )
}

function normalizeTagList(raw: string) {
  return raw
    .split(/[,，]/)
    .map((tag) => tag.trim().slice(0, 32))
    .filter(Boolean)
}

export function PlanEditor({
  editor,
  projects,
  tasks,
  onClose,
  onChanged,
  onTaskSaved,
  onTaskRemoved,
}: {
  editor: EditorState
  projects: Project[]
  tasks: Task[]
  onClose: () => void
  onChanged: (removedProjectId?: string) => Promise<void>
  onTaskSaved: (id: string) => Promise<void>
  onTaskRemoved: () => Promise<void>
}) {
  const storeProject = useServerFn(saveProject)
  const storeTask = useServerFn(saveTask)
  const removeProject = useServerFn(deleteProject)
  const removeTask = useServerFn(deleteTask)
  const formRef = useRef<HTMLFormElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const isProject = editor.kind === 'project'
  const noun = isProject ? '项目' : '任务'
  const existing = isProject ? editor.project : editor.task
  const initialTask = isProject ? undefined : editor.task
  const originalProject = isProject ? '' : editor.projectId
  const [taskProjectId, setTaskProjectId] = useState(originalProject)
  const [parentId, setParentId] = useState(
    isProject ? null : (editor.parentId ?? initialTask?.parentId ?? null),
  )
  const [relatedIds, setRelatedIds] = useState(initialTask?.relatedTaskIds ?? [])
  const [blockerIds, setBlockerIds] = useState(initialTask?.blockedByTaskIds ?? [])
  const [tags, setTags] = useState<string[]>(initialTask?.tags ?? [])
  const [tagDraft, setTagDraft] = useState('')
  const [dueDate, setDueDate] = useState(initialTask?.dueDate ?? '')
  const [relationsOpen, setRelationsOpen] = useState(() =>
    Boolean(
      !isProject &&
      (editor.parentId ||
        initialTask?.parentId ||
        initialTask?.relatedTaskIds.length ||
        initialTask?.blockedByTaskIds.length),
    ),
  )

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      titleRef.current?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [])

  const onSaveShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (busy || confirming || event.isComposing) return
    if (
      (event.metaKey || event.ctrlKey) &&
      (event.key === 'Enter' || event.key.toLowerCase() === 's')
    ) {
      event.preventDefault()
      formRef.current?.requestSubmit()
    }
  })

  useEffect(() => {
    const handler = (event: KeyboardEvent) => onSaveShortcut(event)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const sameProject = tasks.filter(
    (task) => task.projectId === taskProjectId && task.id !== initialTask?.id,
  )
  const hasChildren = Boolean(initialTask && tasks.some((task) => task.parentId === initialTask.id))
  const fixedProject =
    !isProject &&
    Boolean(
      editor.parentId ||
      initialTask?.parentId ||
      initialTask?.relatedTaskIds.length ||
      initialTask?.blockedByTaskIds.length ||
      initialTask?.blockingTaskIds.length ||
      hasChildren,
    )
  const projectItems = projects
    .filter(({ id }) => !fixedProject || id === originalProject)
    .map(({ id, name }) => ({ value: id, label: name }))

  // 收集当前项目 / 工作台已有标签作为快捷建议
  const tagSuggestions = useMemo(() => {
    if (isProject) return []
    const counts = new Map<string, number>()
    for (const task of tasks) {
      const weight = task.projectId === taskProjectId ? 3 : 1
      for (const tag of task.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + weight)
      }
    }
    return [...counts.entries()]
      .filter(([tag]) => !tags.includes(tag))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([tag]) => tag)
  }, [isProject, tasks, taskProjectId, tags])

  const relationCount = (parentId ? 1 : 0) + blockerIds.length + relatedIds.length

  const datePresets = useMemo(
    () => [
      { label: '今天', value: localIsoDate(0) },
      { label: '明天', value: localIsoDate(1) },
      { label: '3 天后', value: localIsoDate(3) },
      { label: '下周一', value: nextMondayIsoDate() },
    ],
    [],
  )

  function commitTagDraft(raw = tagDraft) {
    const additions = normalizeTagList(raw)
    if (additions.length === 0) return
    setTags((prev) => [...new Set([...prev, ...additions])].slice(0, 20))
    setTagDraft('')
  }

  async function run(
    action: () => Promise<unknown>,
    failure: string,
    successTitle: string,
    removedProjectId?: string,
  ) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message || failure : failure)
      setBusy(false)
      return
    }
    try {
      await onChanged(removedProjectId)
      toast.add({ type: 'success', title: successTitle })
    } finally {
      onClose()
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    if (form.has('descriptionImagePending')) return
    const text = (name: string) => {
      const value = form.get(name)
      return typeof value === 'string' ? value.trim() : ''
    }
    if (!text('title')) {
      setError(`请输入${noun}名称。`)
      titleRef.current?.focus()
      return
    }
    const id = existing?.id
    const description = text('description')
    if (!isProject && readTaskDescription(description).text.length > taskDescriptionLimit) {
      setError(`任务描述不能超过 ${taskDescriptionLimit} 字符（含格式）。`)
      return
    }
    const finalTags = [...new Set([...tags, ...normalizeTagList(tagDraft)])].slice(0, 20)
    const successTitle = existing ? `已更新${noun}` : `已创建${noun}`
    void run(
      () =>
        isProject
          ? storeProject({ data: { id, name: text('title'), description } })
          : storeTask({
              data: {
                id,
                title: text('title'),
                description,
                projectId: text('project'),
                status: text('status') as TaskStatus,
                priority: text('priority') as TaskPriority,
                dueDate: dueDate || null,
                tags: finalTags,
                parentId: parentId === initialTask?.parentId ? undefined : parentId,
                relatedTaskIds: relatedIds === initialTask?.relatedTaskIds ? undefined : relatedIds,
                blockedByTaskIds:
                  blockerIds === initialTask?.blockedByTaskIds ? undefined : blockerIds,
              },
            }).then(onTaskSaved),
      `保存${noun}失败，请重试。`,
      successTitle,
    )
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <SheetContent
        className={cn(
          'gap-0 data-[side=right]:w-full',
          isProject ? 'data-[side=right]:sm:max-w-md' : 'data-[side=right]:sm:max-w-xl',
        )}
      >
        <SheetHeader className='border-b border-border/80 p-5 pr-12'>
          <SheetTitle className='flex items-center gap-2'>
            <span>{existing ? `编辑${noun}` : `新建${noun}`}</span>
            {initialTask ? (
              <span className='rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground'>
                {taskNumber(initialTask)}
              </span>
            ) : null}
          </SheetTitle>
          <SheetDescription>
            {isProject ? '用项目归类相关任务和里程碑。' : '设置任务详情、优先级、标签和截止日期。'}
          </SheetDescription>
        </SheetHeader>
        <form ref={formRef} className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <fieldset
            disabled={busy}
            className='grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-5'
          >
            <Field id='plan-title' label={isProject ? '项目名称' : '任务名称'}>
              <Input
                ref={titleRef}
                id='plan-title'
                name='title'
                required
                placeholder={isProject ? '例如：移动端改版、Q4 需求规划…' : '用一句话概括要做的事…'}
                maxLength={isProject ? 100 : 200}
                defaultValue={
                  isProject ? editor.project?.name : (editor.task?.title ?? editor.initialTitle)
                }
              />
            </Field>
            {isProject ? (
              <Field id='plan-description' label='项目简介' hint='选填'>
                <Textarea
                  id='plan-description'
                  name='description'
                  rows={5}
                  placeholder='记录项目目标、范围或关键链接…'
                  maxLength={2000}
                  defaultValue={existing?.description}
                />
              </Field>
            ) : (
              <Suspense
                fallback={
                  <div className='grid gap-2'>
                    <input
                      type='hidden'
                      name='description'
                      value={initialTask?.description ?? ''}
                    />
                    <p className='text-sm font-medium'>任务描述</p>
                    <output className='min-h-36 rounded-xl border border-input p-3 text-sm text-muted-foreground'>
                      正在加载编辑器…
                    </output>
                  </div>
                }
              >
                <TaskDescriptionEditor initial={initialTask?.description ?? ''} disabled={busy} />
              </Suspense>
            )}
            {!isProject ? (
              <>
                <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
                  <Field id='plan-project' label='所属项目'>
                    <PlanSelect
                      className='w-full min-w-0'
                      name='project'
                      triggerId='plan-project'
                      items={projectItems}
                      value={taskProjectId}
                      onValueChange={(id) => {
                        if (!id || id === taskProjectId) return
                        setTaskProjectId(id)
                        setParentId(null)
                        setRelatedIds([])
                        setBlockerIds([])
                      }}
                      disabled={busy}
                      required
                    />
                  </Field>
                  <Field id='plan-status' label='状态'>
                    <PlanSelect<TaskStatus>
                      className='w-full'
                      name='status'
                      triggerId='plan-status'
                      items={statusItems}
                      defaultValue={editor.task?.status ?? editor.status ?? 'todo'}
                      disabled={busy}
                    />
                  </Field>
                  <Field id='plan-priority' label='优先级'>
                    <PlanSelect<TaskPriority>
                      className='w-full'
                      name='priority'
                      triggerId='plan-priority'
                      items={priorityItems}
                      defaultValue={editor.task?.priority ?? 'none'}
                      disabled={busy}
                    />
                  </Field>
                </div>

                <Field id='plan-date' label='截止日期' hint='选填'>
                  <div className='space-y-2'>
                    <div className='flex items-center gap-2'>
                      <div className='relative flex-1'>
                        <CalendarDays
                          className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
                          aria-hidden='true'
                        />
                        <Input
                          id='plan-date'
                          name='dueDate'
                          type='date'
                          className='pl-8 tabular-nums'
                          value={dueDate}
                          onChange={(event) => setDueDate(event.target.value)}
                        />
                      </div>
                      {dueDate ? (
                        <Button
                          type='button'
                          size='sm'
                          variant='ghost'
                          className='shrink-0 text-muted-foreground'
                          onClick={() => setDueDate('')}
                        >
                          清除
                        </Button>
                      ) : null}
                    </div>
                    <div className='flex flex-wrap gap-1.5'>
                      {datePresets.map((preset) => {
                        const active = dueDate === preset.value
                        return (
                          <button
                            key={preset.label}
                            type='button'
                            onClick={() => setDueDate(active ? '' : preset.value)}
                            className={cn(
                              'rounded-md border px-2 py-0.5 text-xs transition-colors',
                              active
                                ? 'border-brand/40 bg-brand/15 text-brand'
                                : 'border-border/70 bg-muted/30 text-muted-foreground hover:border-border hover:text-foreground',
                            )}
                          >
                            {preset.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </Field>

                <Field id='plan-tags' label='标签' hint='回车或逗号添加'>
                  <div className='space-y-2'>
                    <div className='flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background/60 px-2.5 py-1.5 transition-colors focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/20'>
                      <Tag
                        className='size-3.5 shrink-0 text-muted-foreground/70'
                        aria-hidden='true'
                      />
                      {tags.map((tag) => (
                        <Badge
                          key={tag}
                          variant='secondary'
                          className='h-6 gap-1 pr-1 pl-2 text-xs font-normal'
                        >
                          <span>{tag}</span>
                          <button
                            type='button'
                            className='rounded-sm p-0.5 text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground'
                            aria-label={`移除标签 ${tag}`}
                            onClick={() => setTags((prev) => prev.filter((item) => item !== tag))}
                          >
                            <X className='size-3' />
                          </button>
                        </Badge>
                      ))}
                      <input
                        id='plan-tags'
                        type='text'
                        value={tagDraft}
                        placeholder={tags.length ? '继续添加…' : '输入标签名，按回车添加…'}
                        onChange={(event) => {
                          const next = event.target.value
                          if (/[,，]/.test(next)) {
                            commitTagDraft(next)
                          } else {
                            setTagDraft(next)
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && tagDraft.trim()) {
                            event.preventDefault()
                            commitTagDraft()
                          } else if (event.key === 'Backspace' && !tagDraft && tags.length > 0) {
                            setTags((prev) => prev.slice(0, -1))
                          }
                        }}
                        onBlur={() => {
                          if (tagDraft.trim()) commitTagDraft()
                        }}
                        className='min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60'
                      />
                    </div>
                    {tagSuggestions.length > 0 ? (
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <span className='text-[11px] text-muted-foreground/70'>常用：</span>
                        {tagSuggestions.map((tag) => (
                          <button
                            key={tag}
                            type='button'
                            onClick={() =>
                              setTags((prev) =>
                                prev.includes(tag) || prev.length >= 20 ? prev : [...prev, tag],
                              )
                            }
                            className='rounded-md border border-dashed border-border/80 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-brand/40 hover:bg-brand/10 hover:text-foreground'
                          >
                            + {tag}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </Field>

                {!initialTask || taskProjectId === originalProject ? (
                  <div className='overflow-hidden rounded-xl border border-border/70 bg-muted/20'>
                    <button
                      type='button'
                      aria-expanded={relationsOpen}
                      onClick={() => setRelationsOpen((open) => !open)}
                      className='flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted/40'
                    >
                      <span className='flex items-center gap-2'>
                        <GitBranch className='size-4 text-muted-foreground' aria-hidden='true' />
                        <span>任务关联与依赖</span>
                        {relationCount > 0 ? (
                          <span className='rounded-full bg-brand/15 px-1.5 py-0.5 text-[11px] font-medium text-brand tabular-nums'>
                            {relationCount}
                          </span>
                        ) : (
                          <span className='text-xs font-normal text-muted-foreground'>
                            父任务、前置阻塞、关联
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={cn(
                          'size-4 text-muted-foreground transition-transform duration-200',
                          relationsOpen && 'rotate-180',
                        )}
                        aria-hidden='true'
                      />
                    </button>
                    {relationsOpen ? (
                      <div className='grid gap-4 border-t border-border/70 p-3.5'>
                        {!hasChildren ? (
                          <Field id='plan-parent' label='父任务'>
                            <PlanSelect<string>
                              triggerId='plan-parent'
                              className='w-full min-w-0'
                              items={[
                                { value: 'none', label: '无父任务' },
                                ...sameProject.filter((task) => !task.parentId).map(taskItem),
                              ]}
                              value={parentId ?? 'none'}
                              onValueChange={(value) =>
                                setParentId(value && value !== 'none' ? value : null)
                              }
                              disabled={busy}
                            />
                          </Field>
                        ) : null}
                        <TaskReferences
                          id='plan-blockers'
                          label='前置任务（被阻塞于）'
                          prompt='添加前置任务…'
                          tasks={sameProject}
                          selected={blockerIds}
                          onChange={setBlockerIds}
                          disabled={busy}
                        />
                        <TaskReferences
                          id='plan-related'
                          label='关联任务'
                          prompt='添加关联任务…'
                          tasks={sameProject}
                          selected={relatedIds}
                          onChange={setRelatedIds}
                          disabled={busy}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
            {error ? (
              <p
                role='alert'
                className='rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive'
              >
                {error}
              </p>
            ) : null}
          </fieldset>
          <div className='space-y-3 border-t border-border/80 bg-muted/15 p-4'>
            {confirming && existing ? (
              <>
                <p className='text-sm text-destructive'>
                  {isProject
                    ? '删除项目也会永久删除其中的所有任务，此操作无法撤销。'
                    : hasChildren
                      ? '任务将永久删除，子任务会保留为独立任务。'
                      : '删除后无法恢复这项任务。'}
                </p>
                <div className='flex justify-end gap-2'>
                  <Button
                    type='button'
                    variant='outline'
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                  >
                    保留{noun}
                  </Button>
                  <Button
                    type='button'
                    variant='destructive'
                    disabled={busy}
                    onClick={() => {
                      const data = { id: existing.id }
                      void run(
                        () =>
                          isProject
                            ? removeProject({ data })
                            : removeTask({ data }).then(onTaskRemoved),
                        `删除${noun}失败，请重试。`,
                        `已删除${noun}`,
                        isProject ? existing.id : undefined,
                      )
                    }}
                  >
                    {busy ? '删除中…' : `确认删除${noun}`}
                  </Button>
                </div>
              </>
            ) : (
              <div className='flex items-center gap-2'>
                {existing ? (
                  <Button
                    type='button'
                    variant='ghost'
                    className='text-destructive hover:bg-destructive/10 hover:text-destructive'
                    disabled={busy}
                    onClick={() => setConfirming(true)}
                  >
                    删除{noun}
                  </Button>
                ) : null}
                <div className='ml-auto flex gap-2'>
                  <Button type='button' variant='outline' disabled={busy} onClick={onClose}>
                    取消
                  </Button>
                  <Button type='submit' disabled={busy}>
                    {busy ? <Loader2 className='size-3.5 animate-spin' aria-hidden='true' /> : null}
                    {busy ? '保存中…' : `保存${noun}`}
                    {!busy ? (
                      <kbd
                        aria-hidden='true'
                        className='hidden rounded bg-primary-foreground/15 px-1 py-0.5 font-mono text-[10px] sm:inline'
                      >
                        ⌘↵
                      </kbd>
                    ) : null}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
