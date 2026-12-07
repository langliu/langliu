import { Link } from '@tanstack/react-router'
import { BookOpen, ChevronDown, ChevronRight, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'

import { Button } from '~/components/ui/button'
import { type ChapterSummary, formatWords, type MoveDirection } from '~/lib/novel-utils'
import { cn } from '~/lib/utils'

/** 一组章节（未分卷或某一卷）的列表，支持折叠展开、快捷阅读、排序和删除。 */
export function ChapterGroup({
  novelId,
  title,
  subtitle,
  chapters,
  lastReadChapterId = null,
  headerActions,
  busyId,
  defaultOpen = true,
  onAddChapter,
  onMove,
  onDelete,
}: {
  novelId: string
  title: string
  subtitle: string
  chapters: ChapterSummary[]
  /** 上次读到的章节 id，用于在目录里标出续读位置 */
  lastReadChapterId?: string | null
  /** 分卷自己的操作，未分卷没有 */
  headerActions?: ReactNode
  /** 正在处理中的章节 id，用来避免重复点击 */
  busyId: string | null
  defaultOpen?: boolean
  onAddChapter: () => void
  onMove: (chapterId: string, direction: MoveDirection) => void
  onDelete: (chapter: ChapterSummary) => void
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <section className='card-surface overflow-hidden rounded-xl border border-border/70'>
      <header className='flex items-center justify-between gap-3 px-3.5 py-2.5'>
        <button
          type='button'
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className='flex min-w-0 flex-1 items-center gap-2 text-left transition-colors hover:text-brand'
        >
          <ChevronRight
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform duration-200',
              open && 'rotate-90 text-foreground',
            )}
          />
          <h4 className='truncate text-sm font-semibold'>{title}</h4>
          <span className='shrink-0 rounded-full bg-muted/80 px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums'>
            {subtitle}
          </span>
        </button>
        <div className='flex shrink-0 items-center gap-1'>
          {headerActions}
          <Button size='xs' variant='outline' onClick={onAddChapter}>
            <Plus />
            章节
          </Button>
        </div>
      </header>

      {open ? (
        chapters.length === 0 ? (
          <p className='border-t border-border/60 px-4 py-6 text-sm text-muted-foreground'>
            这一组还没有章节。
          </p>
        ) : (
          <ul className='animate-fade divide-y divide-border/50 border-t border-border/60'>
            {chapters.map((chapter, index) => {
              const isLastRead = chapter.id === lastReadChapterId
              return (
                <li
                  key={chapter.id}
                  className={cn(
                    'group flex items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/40',
                    isLastRead && 'bg-brand/[0.06]',
                  )}
                >
                  <span className='w-8 shrink-0 text-right font-mono text-xs text-muted-foreground/75 tabular-nums'>
                    {chapter.index}
                  </span>
                  <Link
                    to='/novels/$novelId/chapters/$chapterId'
                    params={{ novelId, chapterId: chapter.id }}
                    className='min-w-0 flex-1 truncate text-sm text-foreground/95 transition-colors hover:text-brand'
                  >
                    {chapter.title}
                  </Link>
                  {isLastRead ? (
                    <Link
                      to='/read/$novelId/$chapterId'
                      params={{ novelId, chapterId: chapter.id }}
                      className='shrink-0 rounded-full border border-brand/30 bg-brand/12 px-2 py-0.5 text-[10px] font-medium text-brand transition-colors hover:bg-brand/20'
                    >
                      上次读到
                    </Link>
                  ) : null}
                  <span className='shrink-0 text-xs text-muted-foreground/80 tabular-nums'>
                    {formatWords(chapter.wordCount)} 字
                  </span>
                  {/* 触屏没有悬停，所以只在宽屏上收起操作按钮 */}
                  <div className='flex shrink-0 items-center gap-0.5 md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100'>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      aria-label='阅读此章'
                      title='阅读此章'
                      className='hover:text-brand'
                      render={
                        <Link
                          to='/read/$novelId/$chapterId'
                          params={{ novelId, chapterId: chapter.id }}
                        />
                      }
                    >
                      <BookOpen />
                    </Button>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      aria-label='上移'
                      title='上移'
                      disabled={index === 0 || busyId != null}
                      onClick={() => onMove(chapter.id, 'up')}
                    >
                      <ChevronUp />
                    </Button>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      aria-label='下移'
                      title='下移'
                      disabled={index === chapters.length - 1 || busyId != null}
                      onClick={() => onMove(chapter.id, 'down')}
                    >
                      <ChevronDown />
                    </Button>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      aria-label='编辑'
                      title='编辑'
                      render={
                        <Link
                          to='/novels/$novelId/chapters/$chapterId'
                          params={{ novelId, chapterId: chapter.id }}
                        />
                      }
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      aria-label='删除'
                      title='删除'
                      className='hover:text-destructive'
                      disabled={busyId != null}
                      onClick={() => onDelete(chapter)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )
      ) : null}
    </section>
  )
}
