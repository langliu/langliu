import { Link, useBlocker, useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { ArrowLeft, ImagePlus, Loader2, Save, Trash2 } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'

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
import { Textarea } from '~/components/ui/textarea'
import { toast } from '~/components/ui/toast'
import {
  countNovelImages,
  formatNovelImageMarkdown,
  NOVEL_IMAGE_ACCEPT,
  NOVEL_IMAGE_MAX_BYTES,
} from '~/lib/novel-image'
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
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)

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

  async function onPickImage(file: File) {
    if (file.size > NOVEL_IMAGE_MAX_BYTES) {
      setError('单张插图最大 10MB')
      return
    }
    setError(null)
    setUploadingImage(true)
    try {
      const data = new FormData()
      data.append('file', file)
      const { url } = await uploadImage({ data })
      const markdown = formatNovelImageMarkdown(url)
      const el = textareaRef.current
      const start = el?.selectionStart ?? content.length
      const end = el?.selectionEnd ?? content.length
      const prefix = start > 0 && content[start - 1] !== '\n' ? '\n' : ''
      const suffix = end < content.length && content[end] !== '\n' ? '\n' : ''
      const inserted = `${prefix}${markdown}${suffix}`
      setContent((current) => `${current.slice(0, start)}${inserted}${current.slice(end)}`)
      toast.add({ title: '插图已插入正文', type: 'success' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '插图上传失败')
    } finally {
      setUploadingImage(false)
      if (imageInputRef.current) {
        imageInputRef.current.value = ''
      }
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
    <div className='animate-enter mx-auto w-full max-w-3xl flex-1 space-y-5 p-4 md:p-6'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Link
          to='/novels/$novelId'
          params={{ novelId: detail.id }}
          className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground'
        >
          <ArrowLeft className='size-4' />
          返回《{detail.name}》
        </Link>
        {dirty ? (
          <span className='animate-fade inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-400'>
            <span className='size-1.5 animate-pulse rounded-full bg-amber-400' />
            未保存更改
          </span>
        ) : null}
      </div>

      <div className='flex items-baseline justify-between gap-2'>
        <h2 className='text-xl font-bold tracking-tight'>{chapter ? '编辑章节' : '新增章节'}</h2>
        <span className='hidden text-xs text-muted-foreground sm:inline'>按 ⌘S 快捷保存</span>
      </div>

      <form
        ref={formRef}
        className='card-surface space-y-5 rounded-2xl border border-border/70 p-4 md:p-6'
        onSubmit={onSubmit}
      >
        <div className='grid gap-4 sm:grid-cols-[1fr_15rem]'>
          <div className='space-y-2'>
            <Label htmlFor='chapter-title'>标题</Label>
            <Input
              id='chapter-title'
              required
              maxLength={200}
              placeholder='例如：第一章 初入江湖'
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className='space-y-2'>
            <Label>所属分卷</Label>
            <Select<string>
              value={volumeId}
              onValueChange={(value) => value && setVolumeId(value)}
              items={volumeItems}
            >
              <SelectTrigger className='w-full'>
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

        <div className='space-y-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex items-center gap-2'>
              <Label htmlFor='chapter-content'>正文</Label>
              <input
                ref={imageInputRef}
                type='file'
                accept={NOVEL_IMAGE_ACCEPT}
                className='hidden'
                disabled={pending || uploadingImage}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) {
                    void onPickImage(file)
                  }
                }}
              />
              <Button
                type='button'
                size='xs'
                variant='outline'
                disabled={pending || uploadingImage}
                onClick={() => imageInputRef.current?.click()}
              >
                {uploadingImage ? <Loader2 className='animate-spin' /> : <ImagePlus />}
                {uploadingImage ? '上传中…' : '插入插图'}
              </Button>
            </div>
            <span className='text-xs text-muted-foreground tabular-nums'>
              共 {formatWords(words)} 字{imageCount > 0 ? ` · ${imageCount} 张插图` : ''} · 约{' '}
              {readMinutes} 分钟阅读
            </span>
          </div>
          <Textarea
            ref={textareaRef}
            id='chapter-content'
            placeholder='开始书写正文内容…'
            className='field-sizing-fixed min-h-[58vh] resize-y rounded-xl bg-background/50 p-4 text-[15px] leading-8'
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />
        </div>

        {error ? <p className='text-sm text-destructive'>{error}</p> : null}

        <div className='flex items-center justify-between border-t border-border/60 pt-4'>
          {chapter ? (
            <Button
              type='button'
              variant='ghost'
              className='text-destructive hover:bg-destructive/10 hover:text-destructive'
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 />
              删除章节
            </Button>
          ) : (
            <span />
          )}
          <Button
            type='submit'
            disabled={pending || uploadingImage}
            className='bg-brand text-brand-foreground shadow-sm shadow-brand/25 hover:bg-brand/90'
          >
            {pending ? <Loader2 className='animate-spin' /> : <Save />}
            {pending ? '保存中…' : '保存章节'}
          </Button>
        </div>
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
