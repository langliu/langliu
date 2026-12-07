import { Link, useBlocker, useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { ArrowLeft, Loader2, Save, Trash2 } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'

import { ChapterContentEditor } from '~/components/novels/chapter-content-editor'
import { ConfirmDialog } from '~/components/novels/confirm-dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import { toast } from '~/components/ui/toast'
import { countNovelImages, NOVEL_IMAGE_MAX_BYTES } from '~/lib/novel-image'
import { countWords, formatWords, type NovelDetail } from '~/lib/novel-utils'
import { deleteChapter, saveChapter, uploadNovelImage } from '~/lib/novels'

/** 未分卷在下拉里的值；空字符串被 Base UI 用来表示“没有选中项”，不能当普通值用。 */
const NO_VOLUME = 'none'

export function ChapterEditor({
  detail,
  chapter,
  initialVolumeId,
}: {
  detail: NovelDetail
  /** 传入则为编辑已有章节，否则为新建 */
  chapter: {
    id: string
    title: string
    content: string
    wordCount: number
    volumeId: string | null
  } | null
  initialVolumeId?: string | undefined
}) {
  const router = useRouter()
  const save = useServerFn(saveChapter)
  const remove = useServerFn(deleteChapter)
  const uploadImage = useServerFn(uploadNovelImage)
  const [title, setTitle] = useState(chapter?.title ?? '')
  const [content, setContent] = useState(chapter?.content ?? '')
  const [volumeId, setVolumeId] = useState(chapter?.volumeId ?? initialVolumeId ?? NO_VOLUME)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // 保存或删除成功后是我们自己要离开，这时候不该再弹未保存的提示
  const leaving = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)

  const words = countWords(content)
  const imageCount = countNovelImages(content)
  const readMinutes = Math.max(1, Math.round(words / 450))
  const dirty =
    title !== (chapter?.title ?? '') ||
    content !== (chapter?.content ?? '') ||
    volumeId !== (chapter?.volumeId ?? initialVolumeId ?? NO_VOLUME)
  // 未保存就离开时拦一下：站内跳转弹确认框，关标签页走浏览器的离开提示
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })

  const submitForm = useCallback(async () => {
    if (pending || !title.trim()) {
      return
    }
    setPending(true)
    setError(null)

    try {
      await save({
        data: {
          novelId: detail.id,
          id: chapter?.id,
          volumeId: volumeId === NO_VOLUME ? null : volumeId,
          title,
          content,
        },
      })
      leaving.current = true
      toast.add({
        title: chapter ? '章节已保存' : '章节已创建',
        description: title,
        type: 'success',
      })
      await router.invalidate()
      await router.navigate({ to: '/novels/$novelId', params: { novelId: detail.id } })
    } catch (caught) {
      leaving.current = false
      setError(caught instanceof Error ? caught.message : '保存失败')
    } finally {
      setPending(false)
    }
  }, [pending, title, save, detail.id, chapter, volumeId, content, router])

  // 支持 ⌘S / Ctrl+S 快捷保存
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        formRef.current?.requestSubmit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitForm()
  }

  async function onUploadImage(file: File): Promise<string | null> {
    if (file.size > NOVEL_IMAGE_MAX_BYTES) {
      setError('单张插图最大 10MB')
      return null
    }
    setError(null)
    setUploadingImage(true)
    try {
      const data = new FormData()
      data.append('file', file)
      const { url } = await uploadImage({ data })
      toast.add({ title: '插图已插入正文', type: 'success' })
      return url
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '插图上传失败')
      return null
    } finally {
      setUploadingImage(false)
    }
  }

  async function onDelete() {
    if (!chapter) {
      return
    }
    setError(null)
    try {
      await remove({ data: { novelId: detail.id, id: chapter.id } })
      leaving.current = true
      toast.add({ title: '章节已删除', description: chapter.title, type: 'success' })
      await router.invalidate()
      await router.navigate({ to: '/novels/$novelId', params: { novelId: detail.id } })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '删除失败')
    }
  }

  const volumeItems = Object.fromEntries([
    [NO_VOLUME, '未分卷'],
    ...detail.volumes.map((volume) => [volume.id, volume.name]),
  ])

  return (
    <div className='animate-enter flex min-h-0 w-full flex-1 flex-col'>
      <form ref={formRef} className='flex min-h-0 flex-1 flex-col' onSubmit={onSubmit}>
        <div className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-background/40 px-4 py-2.5 md:px-6'>
          <div className='flex min-w-0 items-center gap-2.5'>
            <Link
              to='/novels/$novelId'
              params={{ novelId: detail.id }}
              className='inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground'
            >
              <ArrowLeft className='size-4' />
              <span className='hidden sm:inline'>返回《{detail.name}》</span>
              <span className='sm:hidden'>返回</span>
            </Link>
            <span aria-hidden='true' className='h-4 w-px bg-border/70' />
            <h2 className='truncate text-sm font-semibold tracking-tight'>
              {chapter ? '编辑章节' : '新增章节'}
            </h2>
            {dirty ? (
              <span className='animate-fade inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400'>
                <span className='size-1.5 animate-pulse rounded-full bg-amber-400' />
                未保存
              </span>
            ) : null}
          </div>

          <div className='flex shrink-0 items-center gap-2'>
            <span className='hidden text-xs text-muted-foreground tabular-nums md:inline'>
              共 {formatWords(words)} 字{imageCount > 0 ? ` · ${imageCount} 张插图` : ''} · 约{' '}
              {readMinutes} 分钟阅读
            </span>
            {chapter ? (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                className='text-destructive hover:bg-destructive/10 hover:text-destructive'
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 />
                <span className='hidden sm:inline'>删除章节</span>
              </Button>
            ) : null}
            <Button
              type='submit'
              size='sm'
              disabled={pending || uploadingImage}
              title='保存章节 (⌘S)'
              className='bg-brand text-brand-foreground shadow-sm shadow-brand/25 hover:bg-brand/90'
            >
              {pending ? <Loader2 className='animate-spin' /> : <Save />}
              {pending ? '保存中…' : '保存章节'}
            </Button>
          </div>
        </div>

        <div className='grid shrink-0 gap-3 border-b border-border/60 bg-background/25 px-4 py-3 sm:grid-cols-[1fr_15rem] md:px-6'>
          <div className='flex items-center gap-2.5'>
            <Label htmlFor='chapter-title' className='shrink-0 text-xs text-muted-foreground'>
              标题
            </Label>
            <Input
              id='chapter-title'
              required
              maxLength={200}
              placeholder='例如：第一章 初入江湖'
              className='h-9 bg-background/60 text-sm font-medium'
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className='flex items-center gap-2.5'>
            <Label className='shrink-0 text-xs text-muted-foreground'>分卷</Label>
            <Select<string>
              value={volumeId}
              onValueChange={(value) => value && setVolumeId(value)}
              items={volumeItems}
            >
              <SelectTrigger className='h-9 w-full bg-background/60'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_VOLUME}>未分卷</SelectItem>
                {detail.volumes.map((volume) => (
                  <SelectItem key={volume.id} value={volume.id}>
                    {volume.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {error ? (
          <div className='shrink-0 border-b border-destructive/25 bg-destructive/10 px-4 py-2 text-sm text-destructive md:px-6'>
            {error}
          </div>
        ) : null}

        <ChapterContentEditor
          value={content}
          onChange={setContent}
          onUploadImage={onUploadImage}
          disabled={pending}
          uploadingImage={uploadingImage}
        />
      </form>

      <ConfirmDialog
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title='删除章节'
        description={`确定删除「${chapter?.title ?? ''}」？此操作无法撤销。`}
        onConfirm={() => {
          setConfirmingDelete(false)
          void onDelete()
        }}
      />

      <AlertDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') {
            blocker.reset()
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>有未保存的更改</AlertDialogTitle>
            <AlertDialogDescription>
              这一章的修改还没有保存，离开后会丢失。要放弃更改并离开吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                if (blocker.status === 'blocked') {
                  blocker.reset()
                }
              }}
            >
              留在页面
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (blocker.status !== 'blocked') {
                  return
                }
                leaving.current = true
                blocker.proceed()
              }}
            >
              放弃更改并离开
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
