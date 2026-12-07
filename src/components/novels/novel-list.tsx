import { Link, useRouter } from '@tanstack/react-router'
import { BookOpen, FileUp, Plus, Search, X } from 'lucide-react'
import { type CSSProperties, useMemo, useState } from 'react'

import { ClientDate } from '~/components/novels/client-date'
import { ImportSheet } from '~/components/novels/import-sheet'
import { NovelCover } from '~/components/novels/novel-cover'
import { NovelForm } from '~/components/novels/novel-form'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import {
  formatWords,
  type NovelStatus,
  type NovelSummary,
  novelStatuses,
  novelStatusLabels,
} from '~/lib/novel-utils'
import { cn } from '~/lib/utils'

const STATUS_DOT: Record<NovelStatus, string> = {
  serializing: 'bg-brand',
  completed: 'bg-emerald-400',
  paused: 'bg-amber-400',
}

export function NovelList({ novels }: { novels: NovelSummary[] }) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | NovelStatus>('all')

  const normalizedQuery = query.trim().toLowerCase()

  const statusCounts = useMemo(() => {
    const counts: Record<'all' | NovelStatus, number> = {
      all: novels.length,
      serializing: 0,
      completed: 0,
      paused: 0,
    }
    for (const novel of novels) {
      counts[novel.status] += 1
    }
    return counts
  }, [novels])

  const filtered = useMemo(() => {
    return novels.filter((novel) => {
      if (statusFilter !== 'all' && novel.status !== statusFilter) {
        return false
      }
      if (!normalizedQuery) {
        return true
      }
      return (
        novel.name.toLowerCase().includes(normalizedQuery) ||
        (novel.author?.toLowerCase().includes(normalizedQuery) ?? false)
      )
    })
  }, [novels, statusFilter, normalizedQuery])

  async function onCreated(id: string) {
    await router.invalidate()
    await router.navigate({ to: '/novels/$novelId', params: { novelId: id } })
  }

  return (
    <div className='mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 md:p-6'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='text-lg font-semibold tracking-tight'>我的书架</h2>
          <p className='text-xs text-muted-foreground'>
            共 {novels.length} 本收藏，支持 TXT / EPUB 智能分卷导入
          </p>
        </div>
        <div className='flex items-center gap-2'>
          <Button size='sm' variant='outline' onClick={() => setImporting(true)}>
            <FileUp />
            导入书籍
          </Button>
          <Button
            size='sm'
            onClick={() => setCreating(true)}
            className='bg-brand text-brand-foreground shadow-sm shadow-brand/25 hover:bg-brand/90'
          >
            <Plus />
            新增小说
          </Button>
        </div>
      </div>

      {/* 搜索 + 状态筛选 */}
      {novels.length > 0 ? (
        <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
          <div className='relative w-full sm:max-w-xs'>
            <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
            <Input
              type='search'
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder='搜索书名或作者…'
              aria-label='搜索小说'
              className='h-9 rounded-xl border-border/70 bg-card/70 pr-8 pl-9 text-sm'
            />
            {query ? (
              <button
                type='button'
                aria-label='清空搜索'
                onClick={() => setQuery('')}
                className='absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground'
              >
                <X className='size-3.5' />
              </button>
            ) : null}
          </div>

          <div className='no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5'>
            {(['all', ...novelStatuses] as const).map((status) => {
              const active = statusFilter === status
              const label = status === 'all' ? '全部' : novelStatusLabels[status]
              const count = statusCounts[status]
              return (
                <button
                  key={status}
                  type='button'
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all duration-150',
                    active
                      ? 'border-brand/40 bg-brand/15 text-foreground shadow-xs'
                      : 'border-border/60 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
                  )}
                >
                  {status !== 'all' ? (
                    <span className={cn('size-1.5 rounded-full', STATUS_DOT[status])} />
                  ) : null}
                  <span>{label}</span>
                  <span className='text-[11px] tabular-nums opacity-70'>{count}</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {novels.length === 0 ? (
        <div className='animate-enter bg-dot-grid flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/40 py-20 text-center'>
          <div className='flex size-14 items-center justify-center rounded-2xl bg-brand/15 text-brand ring-1 ring-brand/25'>
            <BookOpen className='size-7' />
          </div>
          <p className='mt-4 text-base font-semibold'>书架还是空的</p>
          <p className='mt-1 max-w-sm text-sm text-muted-foreground'>
            导入一本 TXT 或 EPUB，自动识别分卷与章节，或者先新增一本空书慢慢创作。
          </p>
          <div className='mt-5 flex items-center gap-2'>
            <Button
              size='sm'
              onClick={() => setImporting(true)}
              className='bg-brand text-brand-foreground shadow-md shadow-brand/25 hover:bg-brand/90'
            >
              <FileUp />
              导入书籍
            </Button>
            <Button size='sm' variant='outline' onClick={() => setCreating(true)}>
              <Plus />
              新增小说
            </Button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className='animate-enter flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/70 bg-card/40 py-14 text-center'>
          <p className='text-sm font-medium'>没有符合筛选条件的小说</p>
          <Button
            size='sm'
            variant='outline'
            className='mt-3'
            onClick={() => {
              setQuery('')
              setStatusFilter('all')
            }}
          >
            重置筛选
          </Button>
        </div>
      ) : (
        <div className='grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-5'>
          {filtered.map((novel, index) => (
            <div
              key={novel.id}
              style={{ '--stagger': Math.min(index, 14) } as CSSProperties}
              className='animate-enter group relative flex flex-col'
            >
              <Link
                to='/novels/$novelId'
                params={{ novelId: novel.id }}
                className='-m-2 flex flex-1 flex-col gap-2.5 rounded-2xl p-2 transition-colors duration-200 hover:bg-card/70'
              >
                <div className='relative transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1'>
                  <NovelCover
                    src={novel.cover}
                    name={novel.name}
                    className='w-full shadow-lg shadow-black/30 transition-shadow duration-300 group-hover:shadow-xl group-hover:shadow-brand/15'
                  />
                  {/* 封面左上角毛玻璃状态胶囊 */}
                  <span className='absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/95 ring-1 ring-white/15 backdrop-blur-md'>
                    <span className={cn('size-1.5 rounded-full', STATUS_DOT[novel.status])} />
                    {novelStatusLabels[novel.status]}
                  </span>
                </div>

                <div className='space-y-1 px-0.5'>
                  <span className='block truncate text-sm font-semibold tracking-tight text-foreground transition-colors group-hover:text-brand'>
                    {novel.name}
                  </span>
                  <p className='truncate text-xs text-muted-foreground'>{novel.author ?? '佚名'}</p>
                  <p className='text-[11px] text-muted-foreground/80 tabular-nums'>
                    {novel.chapterCount} 章 · {formatWords(novel.wordCount)} 字
                  </p>
                  {novel.readingProgress ? (
                    <p
                      title={`上次读到：${novel.readingProgress.chapterTitle}`}
                      className='truncate text-[11px] font-medium text-brand/90'
                    >
                      续读 · {novel.readingProgress.chapterTitle}
                    </p>
                  ) : (
                    <p className='text-[11px] text-muted-foreground/60'>
                      更新于 <ClientDate time={novel.updatedAt} />
                    </p>
                  )}
                </div>
              </Link>

              {/* 有章节时悬浮出现快捷阅读入口 */}
              {novel.chapterCount > 0 ? (
                novel.readingProgress ? (
                  <Link
                    to='/read/$novelId/$chapterId'
                    params={{ novelId: novel.id, chapterId: novel.readingProgress.chapterId }}
                    aria-label={`继续阅读《${novel.name}》`}
                    title={`继续阅读：${novel.readingProgress.chapterTitle}`}
                    className='absolute top-2 right-2 z-10 inline-flex size-8 items-center justify-center rounded-full bg-brand/90 text-brand-foreground opacity-0 shadow-lg backdrop-blur transition-all duration-200 group-focus-within:opacity-100 group-hover:opacity-100 hover:scale-105 hover:bg-brand'
                  >
                    <BookOpen className='size-3.5' />
                  </Link>
                ) : (
                  <Link
                    to='/read/$novelId'
                    params={{ novelId: novel.id }}
                    aria-label={`开始阅读《${novel.name}》`}
                    title='开始阅读'
                    className='absolute top-2 right-2 z-10 inline-flex size-8 items-center justify-center rounded-full bg-brand/90 text-brand-foreground opacity-0 shadow-lg backdrop-blur transition-all duration-200 group-focus-within:opacity-100 group-hover:opacity-100 hover:scale-105 hover:bg-brand'
                  >
                    <BookOpen className='size-3.5' />
                  </Link>
                )
              ) : null}
            </div>
          ))}
        </div>
      )}

      <NovelForm open={creating} onOpenChange={setCreating} novel={null} onSaved={onCreated} />
      <ImportSheet
        open={importing}
        onOpenChange={setImporting}
        novel={null}
        onImported={onCreated}
      />
    </div>
  )
}
