import { useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  ArrowUpDown,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  Columns3,
  FileText,
  Folder,
  GitBranch,
  GripVertical,
  LayoutGrid,
  List,
  ListChecks,
  Loader2,
  OctagonAlert,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react'
import {
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import { PageHeader } from '~/components/page-header'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { toast } from '~/components/ui/toast'
import { cn } from '~/lib/utils'

import { readTaskDescription } from '../description'
import { patchTask, saveTask, setTaskStatus, type Task, type WorkspaceData } from '../functions'
import {
  isTaskOverdue,
  taskNumber,
  priorityLabels,
  statusLabels,
  taskStatuses,
  type TaskPriority,
  type TaskStatus,
} from '../model'
import { PlanEditor, type EditorState } from './editor'
import {
  describeDueDate,
  localIsoDate,
  PlanSelect,
  priorityColors,
  priorityItems,
  priorityRank,
  statusColors,
  statusColumnAccent,
  statusIcons,
  statusItems,
} from './plan-select'
import { TaskDetail } from './task-detail'

type ViewMode = 'list' | 'board'
type PriorityFilter = TaskPriority | 'all'
type ScopeFilter = 'all' | 'open' | 'blocked' | 'overdue'
type SortOption = 'default' | 'priority' | 'dueDate' | 'number'
type OptimisticPatch = Partial<Pick<Task, 'status' | 'priority' | 'dueDate'>>

const VIEW_STORAGE_KEY = 'langliu.plan.view'
const VIEW_CHANGE_EVENT = 'langliu:plan-view-change'

const priorityFilterItems = [{ value: 'all' as const, label: '全部优先级' }, ...priorityItems]
const sortItems: { value: SortOption; label: string }[] = [
  { value: 'default', label: '默认排序' },
  { value: 'priority', label: '按优先级' },
  { value: 'dueDate', label: '按截止日期' },
  { value: 'number', label: '按任务编号' },
]

function subscribeView(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener(VIEW_CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener(VIEW_CHANGE_EVENT, callback)
  }
}

function getClientView(): ViewMode {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'board' ? 'board' : 'list'
  } catch {
    return 'list'
  }
}

function getServerView(): ViewMode {
  return 'list'
}

function useViewMode(): [ViewMode, (next: ViewMode) => void] {
  const view = useSyncExternalStore(subscribeView, getClientView, getServerView)
  function setView(next: ViewMode) {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next)
    } catch {
      // 忽略无痕模式或存储受限错误
    }
    window.dispatchEvent(new Event(VIEW_CHANGE_EVENT))
  }
  return [view, setView]
}

function sortTasks(items: Task[], sortBy: SortOption) {
  if (sortBy === 'default') return items
  return [...items].sort((a, b) => {
    if (sortBy === 'priority') {
      const diff = priorityRank[b.priority] - priorityRank[a.priority]
      return diff !== 0 ? diff : b.number - a.number
    }
    if (sortBy === 'dueDate') {
      if (a.dueDate && b.dueDate) {
        const diff = a.dueDate.localeCompare(b.dueDate)
        return diff !== 0 ? diff : priorityRank[b.priority] - priorityRank[a.priority]
      }
      if (a.dueDate) return -1
      if (b.dueDate) return 1
      return priorityRank[b.priority] - priorityRank[a.priority]
    }
    return b.number - a.number
  })
}

function DueDatePill({ dueDate, isDone }: { dueDate: string; isDone: boolean }) {
  const info = describeDueDate(dueDate, isDone)
  return (
    <time
      dateTime={dueDate}
      title={`截止日期：${dueDate}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums',
        info.tone === 'overdue' && 'bg-red-500/12 text-red-400',
        info.tone === 'soon' && 'bg-amber-500/12 text-amber-400',
        info.tone === 'normal' && 'text-muted-foreground',
        info.tone === 'done' && 'text-muted-foreground/70 line-through',
      )}
    >
      <CalendarDays className='size-3 shrink-0' aria-hidden='true' />
      {info.label}
    </time>
  )
}

function QuickAddRow({
  status,
  value,
  busy,
  compact = false,
  onChange,
  onSubmit,
  onExpand,
  onCancel,
}: {
  status: TaskStatus
  value: string
  busy: boolean
  compact?: boolean
  onChange: (value: string) => void
  onSubmit: () => void
  onExpand: () => void
  onCancel: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && value.trim()) onSubmit()
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'animate-fade flex items-center gap-1.5',
        compact
          ? 'rounded-xl border border-brand/40 bg-card p-2 shadow-sm'
          : 'border-b border-border/60 bg-brand/[0.04] px-4 py-2 md:px-5',
      )}
    >
      <Input
        ref={inputRef}
        value={value}
        disabled={busy}
        maxLength={200}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onCancel()
          }
        }}
        placeholder={`添加到「${statusLabels[status]}」，回车创建…`}
        className='h-8 flex-1 border-border/70 bg-background/80 text-sm'
      />
      <Button
        type='button'
        size='icon-xs'
        variant='ghost'
        disabled={busy}
        title='展开完整表单'
        aria-label='展开完整表单'
        onClick={onExpand}
      >
        <SlidersHorizontal />
      </Button>
      <Button
        type='submit'
        size='xs'
        disabled={busy || !value.trim()}
        className='h-8 shrink-0 px-2.5'
      >
        {busy ? <Loader2 className='size-3.5 animate-spin' aria-hidden='true' /> : '添加'}
      </Button>
      <Button
        type='button'
        size='icon-xs'
        variant='ghost'
        disabled={busy}
        aria-label='取消快速添加'
        onClick={onCancel}
      >
        <X />
      </Button>
    </form>
  )
}

export function PlanWorkspace({
  projects,
  tasks,
  projectId,
  taskId,
  onTaskChange,
  onProjectChange,
}: WorkspaceData & {
  projectId?: string
  taskId?: string
  onTaskChange: (id?: string, replace?: boolean) => Promise<void>
  onProjectChange: (id?: string) => Promise<void>
}) {
  const router = useRouter()
  const updateStatus = useServerFn(setTaskStatus)
  const applyTaskPatch = useServerFn(patchTask)
  const storeTask = useServerFn(saveTask)
  const searchRef = useRef<HTMLInputElement>(null)

  const [view, setView] = useViewMode()
  const [query, setQuery] = useState('')
  const [priority, setPriority] = useState<PriorityFilter>('all')
  const [scope, setScope] = useState<ScopeFilter>('all')
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<SortOption>('default')
  const [collapsed, setCollapsed] = useState<Partial<Record<TaskStatus, boolean>>>({})
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [optimistic, setOptimistic] = useState<Record<string, OptimisticPatch>>({})
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({})
  const [drag, setDrag] = useState<{ task: Task; target?: TaskStatus } | null>(null)
  const [quickAddStatus, setQuickAddStatus] = useState<TaskStatus | null>(null)
  const [quickAddTitle, setQuickAddTitle] = useState('')
  const [quickAddBusy, setQuickAddBusy] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  // 合并乐观更新状态，操作后即刻响应
  const effectiveTasks = useMemo(
    () =>
      tasks.map((task) => {
        const patch = optimistic[task.id]
        return patch ? { ...task, ...patch } : task
      }),
    [tasks, optimistic],
  )

  const unfinishedTasks = useMemo(
    () => new Set(effectiveTasks.filter((task) => task.status !== 'done').map((task) => task.id)),
    [effectiveTasks],
  )

  const taskById = useMemo(
    () => new Map(effectiveTasks.map((task) => [task.id, task])),
    [effectiveTasks],
  )

  const childrenStats = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>()
    for (const task of effectiveTasks) {
      if (!task.parentId) continue
      const current = map.get(task.parentId) ?? { total: 0, done: 0 }
      current.total += 1
      if (task.status === 'done') current.done += 1
      map.set(task.parentId, current)
    }
    return map
  }, [effectiveTasks])

  const projectTaskCounts = useMemo(() => {
    const map = new Map<string, { total: number; open: number }>()
    for (const task of effectiveTasks) {
      const current = map.get(task.projectId) ?? { total: 0, open: 0 }
      current.total += 1
      if (task.status !== 'done') current.open += 1
      map.set(task.projectId, current)
    }
    return map
  }, [effectiveTasks])

  const activeProject = projects.find(({ id }) => id === projectId)
  const activeTask = taskId ? taskById.get(taskId) : undefined
  const projectNames = useMemo(
    () => new Map(projects.map(({ id, name }) => [id, name])),
    [projects],
  )

  const scopedTasks = useMemo(
    () =>
      activeProject
        ? effectiveTasks.filter((task) => task.projectId === activeProject.id)
        : effectiveTasks,
    [activeProject, effectiveTasks],
  )

  const today = localIsoDate()
  const stats = useMemo(() => {
    let done = 0
    let inProgress = 0
    let blockedCount = 0
    let overdueCount = 0
    for (const task of scopedTasks) {
      if (task.status === 'done') {
        done += 1
        continue
      }
      if (task.status === 'in_progress') inProgress += 1
      if (task.blockedByTaskIds.some((id) => unfinishedTasks.has(id))) blockedCount += 1
      if (isTaskOverdue(task.dueDate, task.status, today)) overdueCount += 1
    }
    const open = scopedTasks.length - done
    const progress = scopedTasks.length > 0 ? Math.round((done / scopedTasks.length) * 100) : 0
    return { done, open, inProgress, blockedCount, overdueCount, progress }
  }, [scopedTasks, unfinishedTasks, today])

  const needle = query.trim().toLowerCase()
  const { grouped, visibleCount } = useMemo(() => {
    const groups: Record<TaskStatus, Task[]> = {
      backlog: [],
      todo: [],
      in_progress: [],
      done: [],
    }
    let count = 0
    for (const task of scopedTasks) {
      if (priority !== 'all' && task.priority !== priority) continue
      if (selectedTag && !task.tags.includes(selectedTag)) continue
      if (scope === 'open' && task.status === 'done') continue
      if (
        scope === 'blocked' &&
        (task.status === 'done' || !task.blockedByTaskIds.some((id) => unfinishedTasks.has(id)))
      )
        continue
      if (scope === 'overdue' && !isTaskOverdue(task.dueDate, task.status, today)) continue
      if (
        needle &&
        ![
          taskNumber(task),
          task.title,
          readTaskDescription(task.description).text,
          projectNames.get(task.projectId),
          ...task.tags,
        ].some((value) => value?.toLowerCase().includes(needle))
      )
        continue
      groups[task.status].push(task)
      count += 1
    }
    if (sortBy !== 'default') {
      for (const status of taskStatuses) {
        groups[status] = sortTasks(groups[status], sortBy)
      }
    }
    return { grouped: groups, visibleCount: count }
  }, [
    scopedTasks,
    priority,
    selectedTag,
    scope,
    needle,
    projectNames,
    unfinishedTasks,
    sortBy,
    today,
  ])

  const isFiltering =
    Boolean(needle) || priority !== 'all' || scope !== 'all' || Boolean(selectedTag)

  function clearFilters() {
    setQuery('')
    setPriority('all')
    setScope('all')
    setSelectedTag(null)
  }

  function newTask(status?: TaskStatus, initialTitle?: string) {
    const project = activeProject ?? projects[0]
    if (project) setEditor({ kind: 'task', projectId: project.id, status, initialTitle })
  }

  function editTask(task: Task) {
    setEditor({ kind: 'task', task, projectId: task.projectId })
  }

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      if (editor || activeTask) return
      event.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
      return
    }
    if (
      editor ||
      event.repeat ||
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return
    if (
      event.target instanceof Element &&
      event.target.closest(
        'input, textarea, select, [contenteditable], [role=combobox], [role=listbox]',
      )
    )
      return
    const key = event.key.toLowerCase()
    if (key === '/' && !activeTask) {
      event.preventDefault()
      searchRef.current?.focus()
    } else if (key === 'e' && activeTask) {
      event.preventDefault()
      editTask(activeTask)
    } else if (key === 'c' && !activeTask && projects.length) {
      event.preventDefault()
      newTask()
    }
  })

  useEffect(() => {
    const handler = (event: KeyboardEvent) => onShortcut(event)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  async function showTask(id?: string, replace = false) {
    try {
      await onTaskChange(id, replace)
    } catch {
      toast.add({ type: 'error', title: '无法打开任务详情，请重试' })
    }
  }

  async function refresh(removedProjectId?: string) {
    try {
      if (removedProjectId && removedProjectId === projectId) await onProjectChange()
      await router.invalidate()
    } catch {
      toast.add({ type: 'error', title: '工作台刷新失败', description: '请重新加载页面' })
    }
  }

  function setTaskPending(id: string, busy: boolean) {
    setPendingIds((prev) => {
      if (busy) return { ...prev, [id]: true }
      const { [id]: _, ...rest } = prev
      return rest
    })
  }

  function clearOptimisticKey(id: string, keys: (keyof OptimisticPatch)[]) {
    setOptimistic((prev) => {
      const current = prev[id]
      if (!current) return prev
      const next = { ...current }
      for (const key of keys) delete next[key]
      if (Object.keys(next).length === 0) {
        const { [id]: _, ...rest } = prev
        return rest
      }
      return { ...prev, [id]: next }
    })
  }

  async function move(task: Task, status: TaskStatus, silentUndo = false) {
    if (status === task.status || pendingIds[task.id]) return
    const previousStatus = task.status
    setAnnouncement('')
    setTaskPending(task.id, true)
    setOptimistic((prev) => ({ ...prev, [task.id]: { ...prev[task.id], status } }))
    try {
      await updateStatus({ data: { id: task.id, status } })
      await refresh()
      const msg = `${taskNumber(task)} 已移至「${statusLabels[status]}」`
      setAnnouncement(msg)
      toast.add({
        type: status === 'done' ? 'success' : 'info',
        title: msg,
        actionProps: silentUndo
          ? undefined
          : {
              children: '撤销',
              onClick: () => void move({ ...task, status }, previousStatus, true),
            },
      })
    } catch {
      toast.add({ type: 'error', title: '状态更新失败，已恢复原状态' })
    } finally {
      clearOptimisticKey(task.id, ['status'])
      setTaskPending(task.id, false)
    }
  }

  async function quickPatchTask(
    task: Task,
    patch: { priority?: TaskPriority; dueDate?: string | null },
  ) {
    if (pendingIds[task.id]) return
    const keys = Object.keys(patch) as (keyof OptimisticPatch)[]
    setTaskPending(task.id, true)
    setOptimistic((prev) => ({ ...prev, [task.id]: { ...prev[task.id], ...patch } }))
    try {
      await applyTaskPatch({ data: { id: task.id, ...patch } })
      await refresh()
      toast.add({ type: 'success', title: `已更新 ${taskNumber(task)}` })
    } catch {
      toast.add({ type: 'error', title: '更新任务属性失败，请重试' })
    } finally {
      clearOptimisticKey(task.id, keys)
      setTaskPending(task.id, false)
    }
  }

  async function submitQuickAdd(status: TaskStatus) {
    const title = quickAddTitle.trim()
    const targetProject = activeProject ?? projects[0]
    if (!title || !targetProject || quickAddBusy) return
    setQuickAddBusy(true)
    try {
      await storeTask({
        data: {
          projectId: targetProject.id,
          title,
          description: '',
          status,
          priority: 'none',
          dueDate: null,
          tags: selectedTag ? [selectedTag] : [],
        },
      })
      setQuickAddTitle('')
      await refresh()
      toast.add({ type: 'success', title: `已添加到「${statusLabels[status]}」` })
    } catch {
      toast.add({ type: 'error', title: '快速创建失败，请重试' })
    } finally {
      setQuickAddBusy(false)
    }
  }

  async function quickAddChild(parent: Task, title: string) {
    try {
      await storeTask({
        data: {
          projectId: parent.projectId,
          title,
          description: '',
          status: 'todo',
          priority: 'none',
          dueDate: null,
          tags: [],
          parentId: parent.id,
        },
      })
      await refresh()
      toast.add({ type: 'success', title: '已添加子任务' })
    } catch {
      toast.add({ type: 'error', title: '添加子任务失败，请重试' })
    }
  }

  function startCardDrag(event: DragEvent<HTMLElement>, task: Task) {
    if (pendingIds[task.id]) {
      event.preventDefault()
      return
    }
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('button, input, textarea, [role=combobox], [data-no-drag]')) {
      event.preventDefault()
      return
    }
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', taskNumber(task))
    setDrag({ task })
  }

  function toggleGroup(status: TaskStatus) {
    setCollapsed((prev) => ({ ...prev, [status]: !prev[status] }))
  }

  const isBoard = view === 'board'
  const visibleStatuses =
    scope === 'open' || scope === 'blocked' || scope === 'overdue'
      ? taskStatuses.filter((status) => status !== 'done')
      : taskStatuses

  return (
    <div className='flex min-w-0 flex-1 flex-col bg-background'>
      <PageHeader
        title='项目管理'
        description={activeProject ? activeProject.name : `${projects.length} 个项目`}
        actions={
          <div className='flex items-center gap-2'>
            <Button size='sm' variant='outline' onClick={() => setEditor({ kind: 'project' })}>
              <Plus />
              <span className='hidden sm:inline'>新建项目</span>
              <span className='sm:hidden'>项目</span>
            </Button>
            {projects.length > 0 ? (
              <Button size='sm' aria-keyshortcuts='C' onClick={() => newTask()}>
                <Plus />
                <span>新建任务</span>
                <kbd
                  aria-hidden='true'
                  className='hidden rounded bg-primary-foreground/15 px-1 py-0.5 font-mono text-[10px] sm:inline'
                >
                  C
                </kbd>
              </Button>
            ) : null}
          </div>
        }
      />

      <section className='min-w-0 flex-1' aria-label='任务工作台'>
        <output className='sr-only'>{announcement}</output>

        {/* 项目概览与快捷切换区 */}
        <div className='animate-enter space-y-4 px-4 pt-5 pb-4 md:px-6'>
          {projects.length > 1 ? (
            <div
              className='no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5'
              aria-label='快速切换项目'
            >
              <button
                type='button'
                onClick={() => void onProjectChange()}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all',
                  !activeProject
                    ? 'border-brand/40 bg-brand/12 text-foreground shadow-xs'
                    : 'border-border/70 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
                )}
              >
                <LayoutGrid className='size-3.5 text-brand' aria-hidden='true' />
                <span>全部任务</span>
                <span className='rounded-full bg-background/70 px-1.5 py-0.25 text-[10px] tabular-nums'>
                  {effectiveTasks.length}
                </span>
              </button>
              {projects.map((project) => {
                const counts = projectTaskCounts.get(project.id) ?? { total: 0, open: 0 }
                const active = activeProject?.id === project.id
                return (
                  <button
                    key={project.id}
                    type='button'
                    onClick={() => void onProjectChange(project.id)}
                    className={cn(
                      'inline-flex max-w-48 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all',
                      active
                        ? 'border-brand/40 bg-brand/12 text-foreground shadow-xs'
                        : 'border-border/70 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
                    )}
                  >
                    <Folder
                      className={cn('size-3.5 shrink-0', active ? 'text-brand' : 'opacity-65')}
                      aria-hidden='true'
                    />
                    <span className='truncate'>{project.name}</span>
                    <span className='shrink-0 rounded-full bg-background/70 px-1.5 py-0.25 text-[10px] tabular-nums'>
                      {counts.open > 0 ? counts.open : counts.total}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}

          <div className='flex flex-wrap items-end justify-between gap-4'>
            <div className='min-w-0 flex-1 basis-64'>
              <div className='flex min-w-0 items-center gap-2'>
                <h2 className='text-xl font-semibold tracking-tight wrap-anywhere'>
                  {activeProject?.name ?? '全部任务'}
                </h2>
                {activeProject ? (
                  <Button
                    size='icon-xs'
                    variant='ghost'
                    className='text-muted-foreground hover:text-foreground'
                    aria-label='编辑项目'
                    title='编辑项目'
                    onClick={() => setEditor({ kind: 'project', project: activeProject })}
                  >
                    <Pencil />
                  </Button>
                ) : null}
              </div>
              {activeProject?.description ? (
                <p className='mt-1 max-w-prose text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground'>
                  {activeProject.description}
                </p>
              ) : null}

              {scopedTasks.length > 0 ? (
                <div className='mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs'>
                  <div className='flex items-center gap-2.5'>
                    <progress
                      className='sr-only'
                      value={stats.progress}
                      max={100}
                      aria-label='任务完成进度'
                    />
                    <div
                      aria-hidden='true'
                      className='h-1.5 w-28 overflow-hidden rounded-full bg-muted'
                    >
                      <div
                        className='h-full rounded-full bg-gradient-to-r from-brand to-emerald-400 transition-all duration-500 ease-out'
                        style={{ width: `${stats.progress}%` }}
                      />
                    </div>
                    <span className='font-medium text-foreground tabular-nums'>
                      {stats.progress}%
                    </span>
                    <span className='text-muted-foreground tabular-nums'>
                      已完成 {stats.done}/{scopedTasks.length}
                    </span>
                  </div>
                  {stats.inProgress > 0 ? (
                    <span className='inline-flex items-center gap-1 text-amber-400 tabular-nums'>
                      <span className='size-1.5 rounded-full bg-amber-400' aria-hidden='true' />
                      进行中 {stats.inProgress}
                    </span>
                  ) : null}
                  {stats.overdueCount > 0 ? (
                    <button
                      type='button'
                      onClick={() => setScope((prev) => (prev === 'overdue' ? 'all' : 'overdue'))}
                      className='inline-flex items-center gap-1 rounded-md bg-red-500/10 px-1.5 py-0.5 font-medium text-red-400 tabular-nums transition-colors hover:bg-red-500/20'
                    >
                      <CalendarDays className='size-3' aria-hidden='true' />
                      已逾期 {stats.overdueCount}
                    </button>
                  ) : null}
                  {stats.blockedCount > 0 ? (
                    <button
                      type='button'
                      onClick={() => setScope((prev) => (prev === 'blocked' ? 'all' : 'blocked'))}
                      className='inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-400 tabular-nums transition-colors hover:bg-amber-500/20'
                    >
                      <OctagonAlert className='size-3' aria-hidden='true' />
                      受阻 {stats.blockedCount}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {taskId && !activeTask && !editor ? (
          <output className='mx-4 mb-3 block rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2 text-sm text-muted-foreground md:mx-6'>
            任务不存在或当前账号无权访问。
          </output>
        ) : null}

        {projects.length === 0 ? (
          <div className='animate-enter mx-4 my-6 flex flex-col items-center rounded-2xl border border-dashed border-border/80 bg-card/30 px-4 py-20 text-center md:mx-6'>
            <div className='mb-4 flex size-12 items-center justify-center rounded-2xl border border-brand/25 bg-brand/10 text-brand shadow-inner'>
              <ListChecks className='size-6' aria-hidden='true' />
            </div>
            <p className='text-base font-medium'>还没有任何项目</p>
            <p className='mt-1 max-w-sm text-sm text-muted-foreground'>
              创建一个项目来规划里程碑、拆解子任务、跟踪阻塞依赖与看板进度。
            </p>
            <Button className='mt-5' size='sm' onClick={() => setEditor({ kind: 'project' })}>
              <Plus />
              创建第一个项目
            </Button>
          </div>
        ) : (
          <>
            {/* 粘性筛选与视图工具栏 */}
            <div className='sticky top-14 z-10 border-y border-border/75 bg-background/85 px-4 py-2.5 backdrop-blur-md md:px-6'>
              <div className='flex flex-wrap items-center gap-2'>
                <fieldset
                  aria-label='任务视图'
                  className='flex gap-0.5 rounded-lg border border-border/80 bg-muted/45 p-0.5'
                >
                  <Button
                    size='xs'
                    variant={isBoard ? 'ghost' : 'secondary'}
                    aria-pressed={!isBoard}
                    className={cn(!isBoard && 'shadow-xs')}
                    onClick={() => setView('list')}
                  >
                    <List />
                    列表
                  </Button>
                  <Button
                    size='xs'
                    variant={isBoard ? 'secondary' : 'ghost'}
                    aria-pressed={isBoard}
                    className={cn(isBoard && 'shadow-xs')}
                    onClick={() => setView('board')}
                  >
                    <Columns3 />
                    看板
                  </Button>
                </fieldset>

                <fieldset
                  aria-label='快速筛选范围'
                  className='flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/30 p-0.5'
                >
                  {(
                    [
                      { value: 'all', label: '全部', count: scopedTasks.length },
                      { value: 'open', label: '未完成', count: stats.open },
                      { value: 'blocked', label: '受阻', count: stats.blockedCount },
                      { value: 'overdue', label: '逾期', count: stats.overdueCount },
                    ] as const
                  ).map((item) => {
                    const active = scope === item.value
                    return (
                      <button
                        key={item.value}
                        type='button'
                        aria-pressed={active}
                        onClick={() => setScope(item.value)}
                        className={cn(
                          'inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors',
                          active
                            ? 'bg-secondary text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <span>{item.label}</span>
                        {item.count > 0 && item.value !== 'all' ? (
                          <span
                            className={cn(
                              'text-[10px] tabular-nums',
                              item.value === 'overdue' && !active && 'text-red-400',
                              item.value === 'blocked' && !active && 'text-amber-400',
                              active && 'text-muted-foreground',
                            )}
                          >
                            {item.count}
                          </span>
                        ) : null}
                      </button>
                    )
                  })}
                </fieldset>

                <div className='relative min-w-36 flex-1 sm:ml-auto sm:max-w-60'>
                  <Search
                    className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
                    aria-hidden='true'
                  />
                  <Input
                    ref={searchRef}
                    type='search'
                    aria-label='搜索任务'
                    className='h-8 pr-12 pl-8 text-xs'
                    placeholder='搜索标题、编号或标签…'
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        if (query) setQuery('')
                        else event.currentTarget.blur()
                      }
                    }}
                  />
                  {query ? (
                    <button
                      type='button'
                      aria-label='清空搜索'
                      onClick={() => setQuery('')}
                      className='absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground'
                    >
                      <X className='size-3.5' />
                    </button>
                  ) : (
                    <kbd
                      aria-hidden='true'
                      className='pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-border/80 bg-muted/60 px-1 py-0.25 font-mono text-[10px] text-muted-foreground sm:inline'
                    >
                      ⌘K
                    </kbd>
                  )}
                </div>

                <PlanSelect<PriorityFilter>
                  label='按优先级筛选'
                  size='sm'
                  className='h-8 text-xs'
                  items={priorityFilterItems}
                  value={priority}
                  onValueChange={(value) => setPriority(value ?? 'all')}
                />

                <div className='flex items-center'>
                  <PlanSelect<SortOption>
                    label='任务排序方式'
                    size='sm'
                    className='h-8 text-xs'
                    items={sortItems}
                    value={sortBy}
                    onValueChange={(value) => setSortBy(value ?? 'default')}
                  />
                </div>
              </div>

              {selectedTag || isFiltering ? (
                <div className='mt-2 flex flex-wrap items-center gap-2 text-xs'>
                  <span className='text-muted-foreground tabular-nums'>
                    显示 {visibleCount} / {scopedTasks.length} 项任务
                  </span>
                  {selectedTag ? (
                    <span className='inline-flex items-center gap-1 rounded-md border border-brand/35 bg-brand/12 px-2 py-0.5 text-brand'>
                      <Tag className='size-3' aria-hidden='true' />
                      <span>{selectedTag}</span>
                      <button
                        type='button'
                        aria-label={`移除标签筛选 ${selectedTag}`}
                        onClick={() => setSelectedTag(null)}
                        className='rounded hover:bg-brand/20'
                      >
                        <X className='size-3' />
                      </button>
                    </span>
                  ) : null}
                  {sortBy !== 'default' ? (
                    <span className='inline-flex items-center gap-1 text-muted-foreground'>
                      <ArrowUpDown className='size-3' aria-hidden='true' />
                      {sortItems.find((item) => item.value === sortBy)?.label}
                    </span>
                  ) : null}
                  <button
                    type='button'
                    onClick={clearFilters}
                    className='ml-auto text-xs text-brand hover:underline'
                  >
                    重置筛选
                  </button>
                </div>
              ) : null}
            </div>

            {isFiltering && visibleCount === 0 ? (
              <div className='animate-fade mx-4 my-8 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border/75 bg-card/25 px-4 py-14 text-center text-sm text-muted-foreground md:mx-6'>
                <Search className='mb-1 size-7 opacity-40' aria-hidden='true' />
                <p className='font-medium text-foreground'>没有匹配的任务</p>
                <p className='text-xs text-muted-foreground'>试试调整关键词、优先级或状态筛选。</p>
                <Button className='mt-2' size='sm' variant='outline' onClick={clearFilters}>
                  清除所有筛选
                </Button>
              </div>
            ) : (
              <div
                className={cn(
                  isBoard
                    ? 'overflow-x-auto px-4 py-4 md:px-6'
                    : 'space-y-3 px-4 py-4 pb-8 md:px-6',
                )}
              >
                <div
                  className={cn(
                    isBoard ? 'grid min-w-230 grid-cols-4 items-start gap-3.5' : 'space-y-3',
                  )}
                >
                  {visibleStatuses.map((status, statusIndex) => {
                    const Icon = statusIcons[status]
                    const items = grouped[status]
                    const isCollapsed = !isBoard && Boolean(collapsed[status])
                    const isQuickAdding = quickAddStatus === status
                    const isDropTarget = isBoard && drag?.target === status

                    return (
                      // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Drop target only; the card's status select offers the same action without dragging.
                      <section
                        key={status}
                        aria-labelledby={`plan-group-${status}`}
                        style={{ '--stagger': statusIndex } as CSSProperties}
                        onDragOver={
                          isBoard
                            ? (event) => {
                                if (!drag || drag.task.status === status) return
                                event.preventDefault()
                                event.dataTransfer.dropEffect = 'move'
                                if (drag.target !== status) setDrag({ ...drag, target: status })
                              }
                            : undefined
                        }
                        onDragLeave={
                          isBoard
                            ? (event) => {
                                if (
                                  drag?.target !== status ||
                                  (event.relatedTarget instanceof Node &&
                                    event.currentTarget.contains(event.relatedTarget))
                                )
                                  return
                                setDrag({ task: drag.task })
                              }
                            : undefined
                        }
                        onDrop={
                          isBoard
                            ? (event) => {
                                if (!drag || drag.task.status === status) return
                                event.preventDefault()
                                setDrag(null)
                                void move(drag.task, status)
                              }
                            : undefined
                        }
                        className={cn(
                          'animate-enter overflow-hidden rounded-xl border border-border/75 transition-colors',
                          isBoard ? 'flex min-w-0 flex-col bg-muted/25' : 'bg-card/35',
                          isDropTarget && 'border-brand/70 bg-brand/[0.07] ring-1 ring-brand/60',
                        )}
                      >
                        <header
                          className={cn(
                            'flex min-h-10 items-center gap-2 bg-gradient-to-r to-transparent px-3.5 py-2',
                            statusColumnAccent[status],
                            (!isCollapsed || isQuickAdding) && 'border-b border-border/65',
                          )}
                        >
                          {!isBoard ? (
                            <button
                              type='button'
                              aria-expanded={!isCollapsed}
                              aria-label={`${isCollapsed ? '展开' : '折叠'}${statusLabels[status]}`}
                              onClick={() => toggleGroup(status)}
                              className='-ml-1 flex items-center gap-2 rounded-md px-1 py-0.5 transition-colors hover:bg-muted/60'
                            >
                              <ChevronDown
                                className={cn(
                                  'size-3.5 text-muted-foreground transition-transform duration-200',
                                  isCollapsed && '-rotate-90',
                                )}
                                aria-hidden='true'
                              />
                              <Icon
                                className={cn('size-4 shrink-0', statusColors[status])}
                                aria-hidden='true'
                              />
                              <h3
                                id={`plan-group-${status}`}
                                className='text-xs font-semibold tracking-wide'
                              >
                                {statusLabels[status]}
                              </h3>
                            </button>
                          ) : (
                            <>
                              <Icon
                                className={cn('size-4 shrink-0', statusColors[status])}
                                aria-hidden='true'
                              />
                              <h3
                                id={`plan-group-${status}`}
                                className='text-xs font-semibold tracking-wide'
                              >
                                {statusLabels[status]}
                              </h3>
                            </>
                          )}
                          <span className='rounded-full bg-background/70 px-1.5 py-0.25 text-[11px] font-medium text-muted-foreground tabular-nums'>
                            {items.length}
                          </span>
                          <Button
                            className='ml-auto text-muted-foreground hover:text-foreground'
                            size='icon-xs'
                            variant='ghost'
                            title={`快速添加到${statusLabels[status]}`}
                            aria-label={`快速添加${statusLabels[status]}任务`}
                            onClick={() => {
                              if (isCollapsed)
                                setCollapsed((prev) => ({ ...prev, [status]: false }))
                              setQuickAddStatus(status)
                              setQuickAddTitle('')
                            }}
                          >
                            <Plus />
                          </Button>
                        </header>

                        {!isBoard && isQuickAdding ? (
                          <QuickAddRow
                            status={status}
                            value={quickAddTitle}
                            busy={quickAddBusy}
                            onChange={setQuickAddTitle}
                            onSubmit={() => void submitQuickAdd(status)}
                            onExpand={() => {
                              const draft = quickAddTitle.trim()
                              setQuickAddStatus(null)
                              setQuickAddTitle('')
                              newTask(status, draft || undefined)
                            }}
                            onCancel={() => {
                              setQuickAddStatus(null)
                              setQuickAddTitle('')
                            }}
                          />
                        ) : null}

                        {isDropTarget ? (
                          <div className='mx-2.5 mt-2.5 rounded-lg border border-dashed border-brand/60 bg-brand/10 px-3 py-2 text-center text-xs font-medium text-brand'>
                            释放以移至「{statusLabels[status]}」
                          </div>
                        ) : null}

                        {!isCollapsed ? (
                          items.length > 0 ? (
                            <ul
                              className={cn(
                                isBoard ? 'grid gap-2.5 p-2.5' : 'divide-y divide-border/55',
                              )}
                            >
                              {items.map((task) => {
                                const isDone = task.status === 'done'
                                const isPending = Boolean(pendingIds[task.id])
                                const blocked =
                                  !isDone &&
                                  task.blockedByTaskIds.some((id) => unfinishedTasks.has(id))
                                const childStat = childrenStats.get(task.id)
                                const parentTask = task.parentId
                                  ? taskById.get(task.parentId)
                                  : undefined
                                const hasDesc = Boolean(
                                  readTaskDescription(task.description).text.trim(),
                                )
                                const projectName = activeProject
                                  ? undefined
                                  : projectNames.get(task.projectId)
                                const StatusIcon = statusIcons[task.status]

                                if (isBoard) {
                                  return (
                                    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Drag source only; the card's status select offers the same action without dragging.
                                    <li
                                      key={task.id}
                                      draggable={!isPending}
                                      onDragStart={(event) => startCardDrag(event, task)}
                                      onDragEnd={() => setDrag(null)}
                                      className={cn(
                                        'card-surface card-interactive group flex min-w-0 cursor-grab flex-col gap-2.5 rounded-xl border border-border/75 p-3 active:cursor-grabbing',
                                        drag?.task.id === task.id && 'scale-[0.98] opacity-40',
                                        isPending && 'opacity-70',
                                      )}
                                    >
                                      <div className='flex items-center gap-1.5'>
                                        <GripVertical
                                          className='size-3.5 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground pointer-coarse:hidden'
                                          aria-hidden='true'
                                        />
                                        <span className='font-mono text-[11px] text-muted-foreground'>
                                          {taskNumber(task)}
                                        </span>
                                        {task.priority !== 'none' ? (
                                          <span
                                            className={cn(
                                              'inline-flex items-center gap-0.5 text-[11px] font-medium',
                                              priorityColors[task.priority],
                                            )}
                                            title={`优先级：${priorityLabels[task.priority]}`}
                                          >
                                            <ChartNoAxesColumnIncreasing
                                              className='size-3'
                                              aria-hidden='true'
                                            />
                                            {priorityLabels[task.priority]}
                                          </span>
                                        ) : null}
                                        <div className='ml-auto flex items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100'>
                                          <Button
                                            type='button'
                                            size='icon-xs'
                                            variant='ghost'
                                            className='size-6 text-muted-foreground hover:text-foreground'
                                            aria-label={`编辑 ${task.title}`}
                                            title='编辑任务'
                                            onClick={() => editTask(task)}
                                          >
                                            <Pencil className='size-3' />
                                          </Button>
                                          <button
                                            type='button'
                                            disabled={isPending}
                                            aria-label={
                                              isDone
                                                ? `重新打开 ${task.title}`
                                                : `标记 ${task.title} 为已完成`
                                            }
                                            title={isDone ? '标为待办' : '标为已完成'}
                                            onClick={() =>
                                              void move(task, isDone ? 'todo' : 'done')
                                            }
                                            className={cn(
                                              'flex size-6 items-center justify-center rounded-md transition-colors hover:bg-muted',
                                              statusColors[task.status],
                                            )}
                                          >
                                            <StatusIcon className='size-3.5' aria-hidden='true' />
                                          </button>
                                        </div>
                                      </div>

                                      <button
                                        type='button'
                                        onClick={() => void showTask(task.id)}
                                        className='min-w-0 text-left'
                                      >
                                        <p
                                          className={cn(
                                            'text-sm leading-snug font-medium wrap-anywhere transition-colors group-hover:text-brand',
                                            isDone &&
                                              'text-muted-foreground line-through decoration-muted-foreground/50',
                                          )}
                                        >
                                          {task.title}
                                        </p>
                                      </button>

                                      <div className='flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground'>
                                        {blocked ? (
                                          <span className='inline-flex items-center gap-1 rounded-md bg-amber-500/12 px-1.5 py-0.5 font-medium text-amber-400'>
                                            <OctagonAlert className='size-3' aria-hidden='true' />
                                            受阻
                                          </span>
                                        ) : null}
                                        {task.dueDate ? (
                                          <DueDatePill dueDate={task.dueDate} isDone={isDone} />
                                        ) : null}
                                        {childStat ? (
                                          <span
                                            className='inline-flex items-center gap-1 rounded-md bg-muted/60 px-1.5 py-0.5 tabular-nums'
                                            title={`子任务进度 ${childStat.done}/${childStat.total}`}
                                          >
                                            <GitBranch className='size-3' aria-hidden='true' />
                                            {childStat.done}/{childStat.total}
                                          </span>
                                        ) : null}
                                        {parentTask ? (
                                          <span
                                            className='inline-flex max-w-28 items-center gap-0.5 truncate rounded-md bg-muted/50 px-1.5 py-0.5 font-mono text-[10px]'
                                            title={`父任务：${parentTask.title}`}
                                          >
                                            ↳ {taskNumber(parentTask)}
                                          </span>
                                        ) : null}
                                        {hasDesc ? (
                                          <span title='包含任务描述'>
                                            <FileText
                                              className='size-3 opacity-65'
                                              aria-hidden='true'
                                            />
                                          </span>
                                        ) : null}
                                        {projectName ? (
                                          <span className='max-w-28 truncate rounded-md bg-muted/50 px-1.5 py-0.5'>
                                            {projectName}
                                          </span>
                                        ) : null}
                                        {task.tags.slice(0, 2).map((tag) => (
                                          <button
                                            key={tag}
                                            type='button'
                                            onClick={() =>
                                              setSelectedTag((prev) => (prev === tag ? null : tag))
                                            }
                                            className={cn(
                                              'max-w-24 truncate rounded-md border px-1.5 py-0.25 text-[11px] transition-colors',
                                              selectedTag === tag
                                                ? 'border-brand/50 bg-brand/15 text-brand'
                                                : 'border-border/70 bg-muted/40 text-muted-foreground hover:border-border hover:text-foreground',
                                            )}
                                          >
                                            {tag}
                                          </button>
                                        ))}
                                        {task.tags.length > 2 ? (
                                          <span className='text-[10px]'>
                                            +{task.tags.length - 2}
                                          </span>
                                        ) : null}
                                      </div>

                                      <div
                                        data-no-drag
                                        className='flex items-center justify-end border-t border-border/45 pt-2'
                                      >
                                        <PlanSelect<TaskStatus>
                                          label={`${task.title}的状态`}
                                          items={statusItems}
                                          className={cn(
                                            'h-7 border-transparent bg-muted/40 text-xs hover:border-border/80',
                                            statusColors[task.status],
                                          )}
                                          size='sm'
                                          value={task.status}
                                          disabled={isPending}
                                          onValueChange={(value) => {
                                            if (value) void move(task, value)
                                          }}
                                        />
                                      </div>
                                    </li>
                                  )
                                }

                                // 列表视图行
                                return (
                                  <li
                                    key={task.id}
                                    className={cn(
                                      'group flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2.5 transition-colors hover:bg-muted/35 md:px-4',
                                      isPending && 'opacity-70',
                                    )}
                                  >
                                    <button
                                      type='button'
                                      disabled={isPending}
                                      aria-label={
                                        isDone
                                          ? `将 ${task.title} 重新打开`
                                          : `将 ${task.title} 标为已完成`
                                      }
                                      title={isDone ? '点击重新打开' : '点击标为已完成'}
                                      onClick={() => void move(task, isDone ? 'todo' : 'done')}
                                      className={cn(
                                        'flex size-6 shrink-0 items-center justify-center rounded-md transition-all hover:scale-110 hover:bg-muted',
                                        statusColors[task.status],
                                      )}
                                    >
                                      <StatusIcon className='size-4' aria-hidden='true' />
                                    </button>

                                    <button
                                      type='button'
                                      onClick={() => void showTask(task.id)}
                                      className='flex min-w-0 flex-1 basis-52 items-center gap-2 text-left'
                                    >
                                      <span className='shrink-0 font-mono text-xs text-muted-foreground/80'>
                                        {taskNumber(task)}
                                      </span>
                                      <span
                                        className={cn(
                                          'min-w-0 truncate text-sm font-medium transition-colors group-hover:text-brand',
                                          isDone &&
                                            'text-muted-foreground line-through decoration-muted-foreground/50',
                                        )}
                                      >
                                        {task.title}
                                      </span>
                                      {parentTask ? (
                                        <span
                                          className='hidden shrink-0 rounded bg-muted/60 px-1.5 py-0.25 font-mono text-[10px] text-muted-foreground sm:inline'
                                          title={`父任务：${parentTask.title}`}
                                        >
                                          ↳ {taskNumber(parentTask)}
                                        </span>
                                      ) : null}
                                      {childStat ? (
                                        <span
                                          className='inline-flex shrink-0 items-center gap-1 rounded-md bg-muted/60 px-1.5 py-0.25 text-[11px] text-muted-foreground tabular-nums'
                                          title={`子任务完成进度：${childStat.done}/${childStat.total}`}
                                        >
                                          <GitBranch className='size-3' aria-hidden='true' />
                                          {childStat.done}/{childStat.total}
                                        </span>
                                      ) : null}
                                      {hasDesc ? (
                                        <FileText
                                          className='hidden size-3.5 shrink-0 text-muted-foreground/55 sm:inline'
                                          aria-hidden='true'
                                        />
                                      ) : null}
                                    </button>

                                    <div className='ml-auto flex flex-wrap items-center gap-1.5 text-xs'>
                                      {blocked ? (
                                        <span className='inline-flex items-center gap-1 rounded-md bg-amber-500/12 px-1.5 py-0.5 text-[11px] font-medium text-amber-400'>
                                          <OctagonAlert className='size-3' aria-hidden='true' />
                                          受阻
                                        </span>
                                      ) : null}
                                      {projectName ? (
                                        <Badge
                                          variant='outline'
                                          className='max-w-32 truncate border-border/70 bg-muted/30 font-normal text-muted-foreground'
                                        >
                                          {projectName}
                                        </Badge>
                                      ) : null}
                                      {task.tags.slice(0, 2).map((tag) => (
                                        <button
                                          key={tag}
                                          type='button'
                                          onClick={() =>
                                            setSelectedTag((prev) => (prev === tag ? null : tag))
                                          }
                                          className={cn(
                                            'max-w-24 truncate rounded-md border px-1.5 py-0.5 text-[11px] transition-colors',
                                            selectedTag === tag
                                              ? 'border-brand/50 bg-brand/15 text-brand'
                                              : 'border-border/70 bg-muted/30 text-muted-foreground hover:border-border hover:text-foreground',
                                          )}
                                        >
                                          {tag}
                                        </button>
                                      ))}
                                      {task.tags.length > 2 ? (
                                        <span className='text-[11px] text-muted-foreground'>
                                          +{task.tags.length - 2}
                                        </span>
                                      ) : null}
                                      {task.priority !== 'none' ? (
                                        <span
                                          className={cn(
                                            'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                                            priorityColors[task.priority],
                                          )}
                                          title={`优先级：${priorityLabels[task.priority]}`}
                                        >
                                          <ChartNoAxesColumnIncreasing
                                            className='size-3'
                                            aria-hidden='true'
                                          />
                                          {priorityLabels[task.priority]}
                                        </span>
                                      ) : null}
                                      {task.dueDate ? (
                                        <DueDatePill dueDate={task.dueDate} isDone={isDone} />
                                      ) : null}
                                      <Button
                                        type='button'
                                        size='icon-xs'
                                        variant='ghost'
                                        className='size-7 text-muted-foreground opacity-100 transition-opacity hover:text-foreground sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100'
                                        aria-label={`编辑 ${task.title}`}
                                        title='编辑任务'
                                        onClick={() => editTask(task)}
                                      >
                                        <Pencil className='size-3.5' />
                                      </Button>
                                      <PlanSelect<TaskStatus>
                                        label={`${task.title}的状态`}
                                        items={statusItems}
                                        className={cn(
                                          'h-7 shrink-0 border-transparent bg-transparent text-xs hover:border-border/80 hover:bg-muted/50',
                                          statusColors[task.status],
                                        )}
                                        size='sm'
                                        value={task.status}
                                        disabled={isPending}
                                        onValueChange={(value) => {
                                          if (value) void move(task, value)
                                        }}
                                      />
                                    </div>
                                  </li>
                                )
                              })}
                            </ul>
                          ) : !isQuickAdding ? (
                            <div
                              className={cn(
                                'flex items-center justify-between gap-2 text-xs text-muted-foreground/75',
                                isBoard ? 'px-3 py-5' : 'px-4 py-2.5',
                              )}
                            >
                              <span>暂无任务</span>
                              {!isBoard ? (
                                <button
                                  type='button'
                                  onClick={() => {
                                    setQuickAddStatus(status)
                                    setQuickAddTitle('')
                                  }}
                                  className='inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
                                >
                                  <Plus className='size-3' aria-hidden='true' />
                                  添加任务
                                </button>
                              ) : null}
                            </div>
                          ) : null
                        ) : null}

                        {isBoard ? (
                          <div className='p-2.5 pt-0'>
                            {isQuickAdding ? (
                              <QuickAddRow
                                compact
                                status={status}
                                value={quickAddTitle}
                                busy={quickAddBusy}
                                onChange={setQuickAddTitle}
                                onSubmit={() => void submitQuickAdd(status)}
                                onExpand={() => {
                                  const draft = quickAddTitle.trim()
                                  setQuickAddStatus(null)
                                  setQuickAddTitle('')
                                  newTask(status, draft || undefined)
                                }}
                                onCancel={() => {
                                  setQuickAddStatus(null)
                                  setQuickAddTitle('')
                                }}
                              />
                            ) : (
                              <button
                                type='button'
                                onClick={() => {
                                  setQuickAddStatus(status)
                                  setQuickAddTitle('')
                                }}
                                className='flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border/65 py-1.5 text-xs text-muted-foreground transition-colors hover:border-brand/40 hover:bg-brand/5 hover:text-foreground'
                              >
                                <Plus className='size-3.5' aria-hidden='true' />
                                快速添加任务
                              </button>
                            )}
                          </div>
                        ) : null}
                      </section>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {editor ? (
        <PlanEditor
          editor={editor}
          projects={projects}
          tasks={effectiveTasks}
          onClose={() => setEditor(null)}
          onChanged={refresh}
          onTaskSaved={(id) => showTask(id, Boolean(activeTask))}
          onTaskRemoved={() => showTask(undefined, true)}
        />
      ) : activeTask ? (
        <TaskDetail
          key={activeTask.id}
          task={activeTask}
          tasks={effectiveTasks}
          projectName={projectNames.get(activeTask.projectId)}
          onClose={() => void showTask(undefined, true)}
          onOpen={(task) => void showTask(task.id)}
          onEdit={() => editTask(activeTask)}
          onAddChild={() =>
            setEditor({ kind: 'task', projectId: activeTask.projectId, parentId: activeTask.id })
          }
          onStatusChange={(target, next) => move(target, next)}
          onQuickPatch={(target, patch) => quickPatchTask(target, patch)}
          onQuickAddChild={quickAddChild}
          onSelectTag={(tag) => setSelectedTag(tag)}
          onSelectProject={(id) => void onProjectChange(id)}
        />
      ) : null}
    </div>
  )
}
