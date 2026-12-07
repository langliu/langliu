import { Link, useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { ChapterGroup } from '~/components/novels/chapter-group'
import { ConfirmDialog } from '~/components/novels/confirm-dialog'
import { ImportSheet } from '~/components/novels/import-sheet'
import { NovelCover } from '~/components/novels/novel-cover'
import { NovelForm } from '~/components/novels/novel-form'
import { VolumeForm } from '~/components/novels/volume-form'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { toast } from '~/components/ui/toast'
import {
  type ChapterSummary,
  formatWords,
  type NovelDetail,
  type NovelStatus,
  type NovelVolumeGroup,
  novelStatusLabels,
} from '~/lib/novel-utils'
import { deleteChapter, deleteNovel, deleteVolume, moveChapter, moveVolume } from '~/lib/novels'
import { cn } from '~/lib/utils'

const totalWords = (chapters: ChapterSummary[]) =>
  chapters.reduce((total, chapter) => total + chapter.wordCount, 0)

const STATUS_BADGE: Record<NovelStatus, string> = {
  serializing: 'border-brand/30 bg-brand/15 text-brand',
  completed: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400',
  paused: 'border-amber-500/30 bg-amber-500/15 text-amber-400',
}

export function NovelManage({ detail }: { detail: NovelDetail }) {
  const router = useRouter()
  const removeChapter = useServerFn(deleteChapter)
  const removeVolume = useServerFn(deleteVolume)
  const removeNovel = useServerFn(deleteNovel)
  const shiftChapter = useServerFn(moveChapter)
  const shiftVolume = useServerFn(moveVolume)

  const [editing, setEditing] = useState(false)
  const [chapterQuery, setChapterQuery] = useState('')
  const [volumeForm, setVolumeForm] = useState<{
    open: boolean
    volume: { id: string; name: string } | null
  }>({ open: false, volume: null })
  const [deletingChapter, setDeletingChapter] = useState<ChapterSummary | null>(null)
  const [deletingVolume, setDeletingVolume] = useState<NovelVolumeGroup | null>(null)
  const [deletingNovel, setDeletingNovel] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const normalizedQuery = chapterQuery.trim().toLowerCase()

  const filteredLoose = useMemo(() => {
    if (!normalizedQuery) {
      return detail.looseChapters
    }
    return detail.looseChapters.filter(
      (chapter) =>
        chapter.title.toLowerCase().includes(normalizedQuery) ||
        String(chapter.index).includes(normalizedQuery),
    )
  }, [detail.looseChapters, normalizedQuery])

  const filteredVolumes = useMemo(() => {
    if (!normalizedQuery) {
      return detail.volumes
    }
    return detail.volumes
      .map((volume) => ({
        ...volume,
        chapters: volume.chapters.filter(
          (chapter) =>
            chapter.title.toLowerCase().includes(normalizedQuery) ||
            volume.name.toLowerCase().includes(normalizedQuery) ||
            String(chapter.index).includes(normalizedQuery),
        ),
      }))
      .filter((volume) => volume.chapters.length > 0)
  }, [detail.volumes, normalizedQuery])

  /** 所有会改动数据的操作走这里：统一处理进行中状态、错误提示和刷新。 */
  async function run(
    key: string,
    task: () => Promise<unknown>,
    options?: { successMessage?: string; done?: () => unknown },
  ) {
    setBusy(key)
    setError(null)
    try {
      await task()
      if (options?.successMessage) {
        toast.add({ title: options.successMessage, type: 'success' })
      }
      await options?.done?.()
      await router.invalidate()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '操作失败'
      setError(message)
      toast.add({ title: '操作失败', description: message, type: 'error' })
    } finally {
      setBusy(null)
    }
  }

  function openNewChapter(volumeId?: string) {
    void router.navigate({
      to: '/novels/$novelId/chapters/new',
      params: { novelId: detail.id },
      search: volumeId ? { volumeId } : {},
    })
  }

  return (
    <div className='mx-auto w-full max-w-5xl flex-1 space-y-6 p-4 md:p-6'>
      {/* 氛围感书籍详情 Hero 卡片 */}
      <section className='animate-enter card-surface relative overflow-hidden rounded-2xl border border-border/70 p-5 md:p-6'>
        {detail.cover ? (
          <img
            src={detail.cover}
            alt=''
            aria-hidden='true'
            referrerPolicy='no-referrer'
            className='pointer-events-none absolute -top-12 -right-12 h-64 w-64 rounded-full object-cover opacity-15 blur-3xl'
          />
        ) : (
          <div
            aria-hidden='true'
            className='pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-brand/15 blur-3xl'
          />
        )}

        <div className='relative flex flex-col gap-5 sm:flex-row'>
          <NovelCover
            src={detail.cover}
            name={detail.name}
            className='w-28 shrink-0 shadow-xl shadow-black/40 sm:w-32'
          />
          <div className='flex min-w-0 flex-1 flex-col justify-between gap-3'>
            <div className='space-y-2.5'>
              <div className='flex flex-wrap items-center gap-2'>
                <h2 className='text-xl font-bold tracking-tight md:text-2xl'>{detail.name}</h2>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
                    STATUS_BADGE[detail.status],
                  )}
                >
                  {novelStatusLabels[detail.status]}
                </span>
              </div>

              <div className='flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground'>
                <span className='font-medium text-foreground/85'>{detail.author ?? '佚名'}</span>
                <span className='inline-flex items-center gap-1 tabular-nums'>
                  <FileText className='size-3.5 text-brand/80' />
                  {detail.chapterCount} 章
                </span>
                <span className='tabular-nums'>{formatWords(detail.wordCount)} 字</span>
                {detail.volumes.length > 0 ? (
                  <span className='inline-flex items-center gap-1 tabular-nums'>
                    <Layers className='size-3.5 text-brand/80' />
                    {detail.volumes.length} 卷
                  </span>
                ) : null}
              </div>

              {detail.intro ? (
                <p className='line-clamp-3 max-w-2xl text-sm leading-relaxed whitespace-pre-line text-muted-foreground'>
                  {detail.intro}
                </p>
              ) : null}

              {detail.readingProgress ? (
                <Link
                  to='/read/$novelId/$chapterId'
                  params={{ novelId: detail.id, chapterId: detail.readingProgress.chapterId }}
                  className='inline-flex max-w-full items-center gap-1.5 rounded-lg border border-brand/25 bg-brand/8 px-2.5 py-1 text-xs text-brand transition-colors hover:bg-brand/15'
                >
                  <BookOpen className='size-3.5 shrink-0' />
                  <span className='truncate'>
                    上次读到：第 {detail.readingProgress.chapterIndex} 章《
                    {detail.readingProgress.chapterTitle}》
                    {Math.round(detail.readingProgress.scrollRatio * 100) > 0
                      ? ` · ${Math.round(detail.readingProgress.scrollRatio * 100)}%`
                      : ''}
                  </span>
                </Link>
              ) : null}
            </div>

            <div className='flex flex-wrap items-center gap-2 pt-1'>
              {detail.chapterCount > 0 ? (
                <Button
                  size='sm'
                  className='bg-brand text-brand-foreground shadow-md shadow-brand/25 hover:bg-brand/90'
                  render={
                    detail.readingProgress ? (
                      <Link
                        to='/read/$novelId/$chapterId'
                        params={{
                          novelId: detail.id,
                          chapterId: detail.readingProgress.chapterId,
                        }}
                      />
                    ) : (
                      <Link to='/read/$novelId' params={{ novelId: detail.id }} />
                    )
                  }
                >
                  <BookOpen />
                  {detail.readingProgress ? '继续阅读' : '开始阅读'}
                </Button>
              ) : null}
              <Button size='sm' variant='outline' onClick={() => setEditing(true)}>
                <Pencil />
                编辑资料
              </Button>
              <Button
                size='sm'
                variant='ghost'
                className='text-destructive hover:bg-destructive/10 hover:text-destructive'
                onClick={() => setDeletingNovel(true)}
              >
                <Trash2 />
                删除
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex items-center gap-3'>
            <h3 className='text-base font-semibold tracking-tight'>分卷与章节</h3>
            {detail.chapterCount > 0 ? (
              <div className='relative w-44 sm:w-60'>
                <Search className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground' />
                <Input
                  type='search'
                  value={chapterQuery}
                  onChange={(event) => setChapterQuery(event.target.value)}
                  placeholder='筛选章节标题或序号…'
                  aria-label='筛选章节'
                  className='h-8 rounded-lg border-border/70 bg-card/60 pr-7 pl-8 text-xs'
                />
                {chapterQuery ? (
                  <button
                    type='button'
                    aria-label='清空章节筛选'
                    onClick={() => setChapterQuery('')}
                    className='absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground'
                  >
                    <X className='size-3.5' />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className='flex flex-wrap gap-2'>
            <Button
              size='sm'
              variant='outline'
              onClick={() => setVolumeForm({ open: true, volume: null })}
            >
              <Plus />
              新增分卷
            </Button>
            <Button size='sm' variant='outline' onClick={() => setImportOpen(true)}>
              <FileUp />
              导入
            </Button>
            <Button
              size='sm'
              onClick={() => openNewChapter()}
              className='bg-brand text-brand-foreground shadow-sm shadow-brand/20 hover:bg-brand/90'
            >
              <Plus />
              新增章节
            </Button>
          </div>
        </div>

        {error ? <p className='text-sm text-destructive'>{error}</p> : null}

        {detail.chapterCount === 0 && detail.volumes.length === 0 ? (
          <div className='animate-enter bg-dot-grid flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/40 py-14 text-center'>
            <p className='text-sm font-medium'>还没有章节</p>
            <p className='mt-1 text-xs text-muted-foreground'>
              可以直接新增章节，也可以先建分卷或一键导入 TXT / EPUB。
            </p>
            <div className='mt-4 flex items-center gap-2'>
              <Button size='sm' onClick={() => openNewChapter()}>
                <Plus />
                新增章节
              </Button>
              <Button size='sm' variant='outline' onClick={() => setImportOpen(true)}>
                <FileUp />
                导入书籍
              </Button>
            </div>
          </div>
        ) : null}

        {normalizedQuery && filteredLoose.length === 0 && filteredVolumes.length === 0 ? (
          <div className='animate-fade rounded-xl border border-dashed border-border/70 py-10 text-center'>
            <p className='text-sm text-muted-foreground'>
              没有找到包含「{chapterQuery.trim()}」的章节
            </p>
            <Button
              size='xs'
              variant='outline'
              className='mt-3'
              onClick={() => setChapterQuery('')}
            >
              清空筛选
            </Button>
          </div>
        ) : null}

        {filteredLoose.length > 0 ? (
          <ChapterGroup
            novelId={detail.id}
            title='未分卷'
            subtitle={`${filteredLoose.length} 章 · ${formatWords(totalWords(filteredLoose))} 字`}
            chapters={filteredLoose}
            lastReadChapterId={detail.readingProgress?.chapterId ?? null}
            busyId={busy}
            onAddChapter={() => openNewChapter()}
            onMove={(chapterId, direction) =>
              run(`chapter:${chapterId}`, () =>
                shiftChapter({ data: { novelId: detail.id, id: chapterId, direction } }),
              )
            }
            onDelete={setDeletingChapter}
          />
        ) : null}

        {filteredVolumes.map((volume, index, volumes) => (
          <ChapterGroup
            key={volume.id}
            novelId={detail.id}
            title={volume.name}
            subtitle={`${volume.chapters.length} 章 · ${formatWords(totalWords(volume.chapters))} 字`}
            chapters={volume.chapters}
            lastReadChapterId={detail.readingProgress?.chapterId ?? null}
            busyId={busy}
            onAddChapter={() => openNewChapter(volume.id)}
            onMove={(chapterId, direction) =>
              run(`chapter:${chapterId}`, () =>
                shiftChapter({ data: { novelId: detail.id, id: chapterId, direction } }),
              )
            }
            onDelete={setDeletingChapter}
            headerActions={
              <>
                <Button
                  variant='ghost'
                  size='icon-xs'
                  aria-label='上移分卷'
                  title='上移分卷'
                  disabled={index === 0 || busy != null || Boolean(normalizedQuery)}
                  onClick={() =>
                    run(`volume:${volume.id}`, () =>
                      shiftVolume({
                        data: { novelId: detail.id, id: volume.id, direction: 'up' },
                      }),
                    )
                  }
                >
                  <ChevronUp />
                </Button>
                <Button
                  variant='ghost'
                  size='icon-xs'
                  aria-label='下移分卷'
                  title='下移分卷'
                  disabled={
                    index === volumes.length - 1 || busy != null || Boolean(normalizedQuery)
                  }
                  onClick={() =>
                    run(`volume:${volume.id}`, () =>
                      shiftVolume({
                        data: { novelId: detail.id, id: volume.id, direction: 'down' },
                      }),
                    )
                  }
                >
                  <ChevronDown />
                </Button>
                <Button
                  variant='ghost'
                  size='icon-xs'
                  aria-label='重命名分卷'
                  title='重命名分卷'
                  disabled={busy != null}
                  onClick={() => setVolumeForm({ open: true, volume })}
                >
                  <Pencil />
                </Button>
                <Button
                  variant='ghost'
                  size='icon-xs'
                  aria-label='删除分卷'
                  title='删除分卷'
                  className='hover:text-destructive'
                  disabled={busy != null}
                  onClick={() => setDeletingVolume(volume)}
                >
                  <Trash2 />
                </Button>
              </>
            }
          />
        ))}
      </div>

      <NovelForm
        open={editing}
        onOpenChange={setEditing}
        novel={detail}
        onSaved={() => router.invalidate()}
      />

      <ImportSheet
        novel={detail}
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => void router.invalidate()}
      />

      <VolumeForm
        open={volumeForm.open}
        onOpenChange={(open) => setVolumeForm((current) => ({ ...current, open }))}
        novelId={detail.id}
        volume={volumeForm.volume}
        onSaved={() => router.invalidate()}
      />

      <ConfirmDialog
        open={deletingChapter != null}
        onOpenChange={(open) => !open && setDeletingChapter(null)}
        title='删除章节'
        description={`确定删除「${deletingChapter?.title}」？此操作无法撤销。`}
        pending={busy != null}
        onConfirm={() => {
          const chapter = deletingChapter
          if (!chapter) {
            return
          }
          void run(
            `chapter:${chapter.id}`,
            () => removeChapter({ data: { novelId: detail.id, id: chapter.id } }),
            {
              successMessage: `已删除「${chapter.title}」`,
              done: () => setDeletingChapter(null),
            },
          )
        }}
      />

      <ConfirmDialog
        open={deletingVolume != null}
        onOpenChange={(open) => !open && setDeletingVolume(null)}
        title='删除分卷'
        description={`确定删除「${deletingVolume?.name}」？卷里的 ${deletingVolume?.chapters.length ?? 0} 章会移到未分卷，不会被删除。`}
        pending={busy != null}
        onConfirm={() => {
          const volume = deletingVolume
          if (!volume) {
            return
          }
          void run(
            `volume:${volume.id}`,
            () => removeVolume({ data: { novelId: detail.id, id: volume.id } }),
            {
              successMessage: `已删除分卷「${volume.name}」`,
              done: () => setDeletingVolume(null),
            },
          )
        }}
      />

      <ConfirmDialog
        open={deletingNovel}
        onOpenChange={setDeletingNovel}
        title='删除小说'
        description={`确定删除《${detail.name}》？它的 ${detail.volumes.length} 个分卷和 ${detail.chapterCount} 章会一起删除，此操作无法撤销。`}
        pending={busy != null}
        onConfirm={() =>
          void run('novel', () => removeNovel({ data: { id: detail.id } }), {
            successMessage: `已删除《${detail.name}》`,
            done: async () => {
              setDeletingNovel(false)
              await router.navigate({ to: '/novels' })
            },
          })
        }
      />
    </div>
  )
}
