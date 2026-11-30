import { useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { FileUp, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { NovelCover } from '~/components/novels/novel-cover'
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import { Switch } from '~/components/ui/switch'
import { Textarea } from '~/components/ui/textarea'
import { parseEpub, type EpubBook } from '~/lib/epub'
import { countNovelImages, extractEpubImageIds, replaceEpubImageUrls } from '~/lib/novel-image'
import {
  formatWords,
  type NovelDetail,
  type NovelStatus,
  novelStatuses,
  novelStatusLabels,
} from '~/lib/novel-utils'
import {
  createNovel,
  importChaptersBatch,
  saveVolume,
  uploadCover,
  uploadNovelImage,
} from '~/lib/novels'
import {
  DEFAULT_SPLIT_SIZE,
  decodeTxt,
  MAX_CHAPTER_CHARS,
  MAX_IMPORT_CHAPTERS,
  type SplitChapter,
  type SplitResult,
  type SplitVolume,
  splitTxt,
} from '~/lib/txt-split'

const BATCH_SIZE = 40
const IMAGE_UPLOAD_CONCURRENCY = 4
const MIN_SPLIT_SIZE = 100

type PreviewItem = { key: string; chapter: SplitChapter; imageCount: number }
type PreviewGroup = { key: string; name: string; isVolume: boolean; items: PreviewItem[] }
type ImportProgress = { phase: 'images' | 'chapters'; done: number; total: number }

/** 选好的文件解析出来的内容 */
type Source =
  | { kind: 'txt'; name: string; encoding: string; split: SplitResult }
  | { kind: 'epub'; name: string; book: EpubBook }

const statusItems = Object.fromEntries(
  novelStatuses.map((status) => [status, novelStatusLabels[status]]),
)

/** 把章节摊平成预览结构，key 用来跟踪勾选状态 */
function toGroups(loose: SplitChapter[], volumes: SplitVolume[]): PreviewGroup[] {
  const groups: PreviewGroup[] = []
  if (loose.length > 0) {
    groups.push({
      key: 'loose',
      name: '未分卷',
      isVolume: false,
      items: loose.map((chapter, i) => ({
        key: `loose:${i}`,
        chapter,
        imageCount: countNovelImages(chapter.content),
      })),
    })
  }
  volumes.forEach((volume, v) => {
    if (volume.chapters.length === 0) {
      return
    }
    groups.push({
      key: `v:${v}`,
      name: volume.name,
      isVolume: true,
      items: volume.chapters.map((chapter, i) => ({
        key: `v:${v}:${i}`,
        chapter,
        imageCount: countNovelImages(chapter.content),
      })),
    })
  })
  return groups
}

function isEpub(buffer: ArrayBuffer): boolean {
  const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength))
  return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04
}

export function ImportSheet({
  open,
  onOpenChange,
  novel,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 传入则把章节追加到这本书；否则导入时新建一本书 */
  novel: NovelDetail | null
  onImported: (novelId: string) => void
}) {
  const router = useRouter()
  const saveNew = useServerFn(createNovel)
  const upload = useServerFn(uploadCover)
  const uploadImage = useServerFn(uploadNovelImage)
  const createVolume = useServerFn(saveVolume)
  const importBatch = useServerFn(importChaptersBatch)

  const fileInput = useRef<HTMLInputElement>(null)
  // 新建那一步成功后记下 ID：后面的章节导入失败、重试时接着往这本书里加
  const createdId = useRef<string | null>(null)
  // 已上传的 EPUB 插图缓存（占位 id -> /novel-images/...），失败重试时不重复上传
  const uploadedImages = useRef<Map<string, string>>(new Map())

  const [source, setSource] = useState<Source | null>(null)
  const [groups, setGroups] = useState<PreviewGroup[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [splitSize, setSplitSize] = useState(String(DEFAULT_SPLIT_SIZE))
  const [preambleMode, setPreambleMode] = useState<'drop' | 'keep'>('drop')
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  // 新建一本书时带的资料，EPUB 里读出来的先填上
  const [name, setName] = useState('')
  const [author, setAuthor] = useState('')
  const [intro, setIntro] = useState('')
  const [status, setStatus] = useState<NovelStatus>('serializing')
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [coverFailed, setCoverFailed] = useState<string | null>(null)
  const [imagesFailed, setImagesFailed] = useState<string | null>(null)

  const cover = coverUrl
  useEffect(() => {
    return () => {
      if (cover) {
        URL.revokeObjectURL(cover)
      }
    }
  }, [cover])

  const reset = () => {
    setSource(null)
    setGroups([])
    setSelected(new Set())
    setPreambleMode('drop')
    setError(null)
    setProgress(null)
    setName('')
    setAuthor('')
    setIntro('')
    setStatus('serializing')
    setCoverFailed(null)
    setImagesFailed(null)
    setCoverUrl(null)
    createdId.current = null
    uploadedImages.current = new Map()
    if (fileInput.current) {
      fileInput.current.value = ''
    }
  }

  function showChapters(loose: SplitChapter[], volumes: SplitVolume[]) {
    const preview = toGroups(loose, volumes)
    setGroups(preview)
    // 超长章节服务端一定会拒收，默认不勾选
    setSelected(
      new Set(
        preview.flatMap((group) =>
          group.items.filter((item) => !item.chapter.oversized).map((item) => item.key),
        ),
      ),
    )
  }

  async function onFile(file: File) {
    setError(null)
    setCoverFailed(null)
    setImagesFailed(null)
    uploadedImages.current = new Map()
    setParsing(true)
    try {
      const buffer = await file.arrayBuffer()
      if (isEpub(buffer)) {
        const book = await parseEpub(buffer)
        showChapters(book.loose, book.volumes)
        setSource({ kind: 'epub', name: file.name, book })
        if (!novel) {
          setName(book.title)
          setAuthor(book.author)
          setIntro(book.intro)
          setStatus('completed')
        }
        setCoverUrl(book.cover ? URL.createObjectURL(book.cover) : null)
      } else {
        const { text, encoding } = decodeTxt(buffer)
        const parsedSize = Number(splitSize)
        const size =
          Number.isFinite(parsedSize) && parsedSize > 0
            ? Math.max(MIN_SPLIT_SIZE, Math.floor(parsedSize))
            : DEFAULT_SPLIT_SIZE
        const split = splitTxt(text, size)
        showChapters(split.loose, split.volumes)
        setSource({ kind: 'txt', name: file.name, encoding, split })
        setCoverUrl(null)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '读取文件失败')
    } finally {
      setParsing(false)
    }
  }

  function reSplit() {
    const file = fileInput.current?.files?.[0]
    if (file && source?.kind === 'txt') {
      void onFile(file)
    }
  }

  const book = source?.kind === 'epub' ? source.book : null
  const split = source?.kind === 'txt' ? source.split : null
  // 新建一本书（而不是往已有的书里加章节）时要填书的信息
  const creating = novel === null
  const busy = progress != null || parsing

  const selectedItems = useMemo(
    () => groups.flatMap((group) => group.items.filter((item) => selected.has(item.key))),
    [groups, selected],
  )
  const selectedImageIds = useMemo(() => {
    if (!book) {
      return []
    }
    const ids = new Set<string>()
    for (const item of selectedItems) {
      for (const id of extractEpubImageIds(item.chapter.content)) {
        if (book.images[id]) {
          ids.add(id)
        }
      }
    }
    return Array.from(ids)
  }, [book, selectedItems])

  const keepPreamble = preambleMode === 'keep' && Boolean(split?.preamble)
  const preambleOversized = Boolean(split && split.preamble.length > MAX_CHAPTER_CHARS)
  const totalChapters = selectedItems.length + (keepPreamble ? 1 : 0)
  const selectedWords =
    selectedItems.reduce((total, item) => total + item.chapter.wordCount, 0) +
    (keepPreamble && split ? split.preambleWordCount : 0)
  const overCap = (novel?.chapterCount ?? 0) + totalChapters > MAX_IMPORT_CHAPTERS
  const hasOversized =
    selectedItems.some((item) => item.chapter.oversized) || (keepPreamble && preambleOversized)
  const trimmedName = name.trim()
  const nameError = !creating
    ? null
    : !trimmedName
      ? '请填写名称'
      : trimmedName.length > 100
        ? '名称最多 100 个字'
        : null
  const canImport = Boolean(source) && totalChapters > 0 && !overCap && !hasOversized && !nameError

  async function onImport() {
    if (!canImport || busy) {
      return
    }
    setError(null)
    setImagesFailed(null)
    setProgress(
      selectedImageIds.length > 0
        ? { phase: 'images', done: 0, total: selectedImageIds.length }
        : { phase: 'chapters', done: 0, total: totalChapters },
    )

    let imported = 0
    let novelId = novel?.id ?? createdId.current
    try {
      if (!novelId) {
        // 封面传不上去不影响导入，书照样建
        let coverPath: string | undefined
        if (coverUrl && book?.cover) {
          try {
            const data = new FormData()
            data.append('file', new File([book.cover], 'cover', { type: book.cover.type }))
            coverPath = (await upload({ data })).url
          } catch (caught) {
            setCoverFailed(caught instanceof Error ? caught.message : '封面上传失败')
          }
        }
        const saved = await saveNew({
          data: {
            name: trimmedName,
            author: author.trim() || undefined,
            intro: intro.trim() || undefined,
            status,
            cover: coverPath,
          },
        })
        novelId = saved.id
        createdId.current = saved.id
      }

      // 先并发上传选中章节引用的 EPUB 插图，再用真实地址替换占位符
      if (book && selectedImageIds.length > 0) {
        const pendingIds = selectedImageIds.filter(
          (id) => !uploadedImages.current.has(id) && Boolean(book.images[id]),
        )
        let doneImages = selectedImageIds.length - pendingIds.length
        setProgress({ phase: 'images', done: doneImages, total: selectedImageIds.length })

        let cursor = 0
        let failedImages = 0
        let fatalError: Error | null = null

        const uploadOne = async (id: string) => {
          const image = book.images[id]
          if (!image) {
            return
          }
          const send = async () => {
            const data = new FormData()
            data.append('file', new File([image.blob], `${id}.${image.ext}`, { type: image.type }))
            return (await uploadImage({ data })).url
          }
          try {
            const url = await send()
            uploadedImages.current.set(id, url)
          } catch (firstError) {
            const message = firstError instanceof Error ? firstError.message : ''
            if (message.includes('对象存储未配置')) {
              fatalError = firstError instanceof Error ? firstError : new Error(message)
              return
            }
            // 单张网络波动时重试一次
            try {
              const url = await send()
              uploadedImages.current.set(id, url)
            } catch {
              failedImages++
            }
          } finally {
            doneImages++
            setProgress({ phase: 'images', done: doneImages, total: selectedImageIds.length })
          }
        }

        const workers = Array.from(
          { length: Math.min(IMAGE_UPLOAD_CONCURRENCY, pendingIds.length) },
          async () => {
            while (!fatalError) {
              const index = cursor++
              if (index >= pendingIds.length) {
                break
              }
              const id = pendingIds[index]
              if (id) {
                await uploadOne(id)
              }
            }
          },
        )
        await Promise.all(workers)
        if (fatalError) {
          throw fatalError
        }
        if (failedImages > 0) {
          setImagesFailed(`有 ${failedImages} 张插图上传失败，已跳过。`)
        }
      }

      setProgress({ phase: 'chapters', done: 0, total: totalChapters })

      // 章节顺序 = 预览顺序：未分卷在前（阅读顺序也在最前），其后各卷
      const queue: { volumeName: string | null; chapters: { title: string; content: string }[] }[] =
        []
      if (keepPreamble && split?.preamble) {
        queue.push({ volumeName: null, chapters: [{ title: '序章', content: split.preamble }] })
      }
      for (const group of groups) {
        const items = group.items.filter((item) => selected.has(item.key))
        if (items.length === 0) {
          continue
        }
        const chapters = items
          .map((item) => ({
            title: item.chapter.title,
            content: book
              ? replaceEpubImageUrls(item.chapter.content, uploadedImages.current)
              : item.chapter.content,
          }))
          .filter((chapter) => chapter.content.length > 0)
        if (chapters.length === 0) {
          continue
        }
        queue.push({
          volumeName: group.isVolume ? group.name : null,
          chapters,
        })
      }

      const actualTotalChapters = queue.reduce((sum, task) => sum + task.chapters.length, 0)
      setProgress({ phase: 'chapters', done: 0, total: Math.max(actualTotalChapters, 1) })

      let volumeId: string | null = null
      let currentVolume: string | null | undefined
      let buffer: { title: string; content: string }[] = []

      const flush = async (targetVolume: string | null) => {
        if (buffer.length === 0) {
          return
        }
        for (let i = 0; i < buffer.length; i += BATCH_SIZE) {
          const batch = buffer.slice(i, i + BATCH_SIZE)
          await importBatch({ data: { novelId, volumeId: targetVolume, chapters: batch } })
          imported += batch.length
          setProgress({
            phase: 'chapters',
            done: imported,
            total: Math.max(actualTotalChapters, 1),
          })
        }
        buffer = []
      }

      for (const task of queue) {
        if (task.volumeName !== currentVolume) {
          await flush(volumeId)
          currentVolume = task.volumeName
          if (task.volumeName) {
            const saved = await createVolume({ data: { novelId, name: task.volumeName } })
            volumeId = saved.id
          } else {
            volumeId = null
          }
        }
        buffer.push(...task.chapters)
        if (buffer.length >= BATCH_SIZE) {
          await flush(volumeId)
        }
      }
      await flush(volumeId)

      await router.invalidate()
      onImported(novelId)
    } catch (caught) {
      if (imported > 0) {
        await router.invalidate()
      }
      const message = caught instanceof Error ? caught.message : '导入失败'
      setError(
        imported > 0
          ? `已导入 ${imported} 章，后续导入失败（${message}）；请检查目录后再继续，避免重复导入。`
          : message,
      )
    } finally {
      setProgress(null)
    }
  }

  const warnings = book ? [...book.warnings, ...(book.coverNote ? [book.coverNote] : [])] : []
  if (coverFailed) {
    warnings.push(`封面没有上传成功：${coverFailed}`)
  }
  if (imagesFailed) {
    warnings.push(imagesFailed)
  }
  const fileLabel =
    source === null
      ? null
      : source.kind === 'txt'
        ? `${source.name}（${source.encoding}）`
        : source.name

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (progress) {
          return
        }
        if (!next) {
          reset()
        }
        onOpenChange(next)
      }}
    >
      <SheetContent side='right' className='flex-col gap-0 sm:max-w-lg'>
        <SheetHeader className='pb-3'>
          <SheetTitle>{creating ? '导入书籍' : '导入章节'}</SheetTitle>
          <SheetDescription>
            {creating
              ? '支持 TXT 和 EPUB。EPUB 会读出书名、作者、简介、封面、插图和目录；导入前可在下方预览核对。'
              : '支持 TXT 和 EPUB，新章节与插图会追加到这本书的末尾。导入前可在下方预览核对。'}
          </SheetDescription>
        </SheetHeader>

        <div className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4'>
          <div className='space-y-2'>
            <input
              ref={fileInput}
              type='file'
              accept='.txt,text/plain,.epub,application/epub+zip'
              className='hidden'
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) {
                  void onFile(file)
                }
              }}
            />
            <Button
              variant='outline'
              className='w-full justify-start'
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <FileUp />
              {parsing ? '正在解析…' : (fileLabel ?? '选择 .txt 或 .epub 文件')}
            </Button>
            {source?.kind === 'txt' ? (
              <div className='flex items-center gap-2'>
                <Label htmlFor='txt-split-size' className='shrink-0 text-xs text-muted-foreground'>
                  识别不到目录时按字数切分
                </Label>
                <Input
                  id='txt-split-size'
                  inputMode='numeric'
                  className='h-7 w-24 text-xs'
                  disabled={busy}
                  value={splitSize}
                  onChange={(event) => setSplitSize(event.target.value)}
                />
                <span className='text-xs text-muted-foreground'>字</span>
                <Button size='xs' variant='ghost' onClick={reSplit} disabled={busy}>
                  重新识别
                </Button>
              </div>
            ) : null}
          </div>

          {creating && source ? (
            <div className='space-y-3 rounded-lg bg-muted/50 p-3'>
              <div className='flex gap-3'>
                {coverUrl ? (
                  <NovelCover
                    src={coverUrl}
                    name={trimmedName || '封面'}
                    className='w-16 shrink-0'
                  />
                ) : null}
                <div className='min-w-0 flex-1 space-y-3'>
                  <div className='space-y-1.5'>
                    <Label htmlFor='import-name' className='text-xs text-muted-foreground'>
                      名称
                    </Label>
                    <Input
                      id='import-name'
                      maxLength={100}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                  <div className='grid grid-cols-2 gap-3'>
                    <div className='space-y-1.5'>
                      <Label htmlFor='import-author' className='text-xs text-muted-foreground'>
                        作者
                      </Label>
                      <Input
                        id='import-author'
                        maxLength={50}
                        value={author}
                        onChange={(event) => setAuthor(event.target.value)}
                      />
                    </div>
                    <div className='space-y-1.5'>
                      <Label className='text-xs text-muted-foreground'>状态</Label>
                      <Select<NovelStatus>
                        value={status}
                        onValueChange={(value) => value && setStatus(value)}
                        items={statusItems}
                      >
                        <SelectTrigger className='w-full'>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {novelStatuses.map((item) => (
                            <SelectItem key={item} value={item}>
                              {novelStatusLabels[item]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='import-intro' className='text-xs text-muted-foreground'>
                  简介
                </Label>
                <Textarea
                  id='import-intro'
                  rows={4}
                  maxLength={2000}
                  className='min-h-0 text-sm'
                  value={intro}
                  onChange={(event) => setIntro(event.target.value)}
                />
              </div>
            </div>
          ) : null}

          {source ? (
            <>
              <div className='space-y-1.5 rounded-lg bg-muted/50 p-3 text-xs'>
                <p>
                  来源：
                  <span className='font-medium'>
                    {source.kind === 'epub' ? 'EPUB 目录' : (split?.rule ?? '按字数切分')}
                  </span>{' '}
                  · 共 {groups.filter((g) => g.isVolume).length} 卷 {totalChapters} 章 · 约{' '}
                  {formatWords(selectedWords)} 字
                  {selectedImageIds.length > 0 ? ` · ${selectedImageIds.length} 张插图` : ''}
                </p>
                {warnings.map((warning) => (
                  <p key={warning} className='flex items-start gap-1 text-destructive'>
                    <TriangleAlert className='mt-0.5 size-3 shrink-0' />
                    {warning}
                  </p>
                ))}
                {nameError ? (
                  <p className='flex items-start gap-1 text-destructive'>
                    <TriangleAlert className='mt-0.5 size-3 shrink-0' />
                    {nameError}
                  </p>
                ) : null}
                {overCap ? (
                  <p className='flex items-start gap-1 text-destructive'>
                    <TriangleAlert className='mt-0.5 size-3 shrink-0' />
                    一本书最多 {MAX_IMPORT_CHAPTERS} 章，当前已选超出上限。
                  </p>
                ) : null}
                {hasOversized ? (
                  <p className='flex items-start gap-1 text-destructive'>
                    <TriangleAlert className='mt-0.5 size-3 shrink-0' />
                    已选内容包含超过 30 万字的章节，请先取消勾选或丢弃超长序章后再导入。
                  </p>
                ) : null}
              </div>

              {split?.preamble ? (
                <div className='space-y-2'>
                  <Label className='text-xs text-muted-foreground'>
                    第一个章节之前还有 {formatWords(split.preambleWordCount)} 字内容
                    {preambleOversized ? '（超过单章 30 万字上限，无法保留）' : ''}
                  </Label>
                  <Select<'drop' | 'keep'>
                    value={preambleMode}
                    onValueChange={(value) => value && setPreambleMode(value)}
                    items={{ drop: '丢弃', keep: '作为「序章」保留' }}
                  >
                    <SelectTrigger className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='drop'>丢弃</SelectItem>
                      <SelectItem value='keep'>作为「序章」保留</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <div className='space-y-3'>
                {groups.map((group) => {
                  const allOn = group.items.every((item) => selected.has(item.key))
                  return (
                    <div key={group.key}>
                      <div className='flex items-center justify-between gap-2 px-1 py-1'>
                        <span className='truncate text-xs font-medium text-muted-foreground'>
                          {group.name} · {group.items.length} 章
                        </span>
                        <button
                          type='button'
                          className='text-xs text-muted-foreground hover:text-foreground'
                          onClick={() =>
                            setSelected((current) => {
                              const next = new Set(current)
                              for (const item of group.items) {
                                if (allOn) {
                                  next.delete(item.key)
                                } else {
                                  next.add(item.key)
                                }
                              }
                              return next
                            })
                          }
                        >
                          {allOn ? '全不选' : '全选'}
                        </button>
                      </div>
                      <ul className='divide-y rounded-lg bg-card ring-1 ring-foreground/10'>
                        {group.items.map((item) => (
                          <li
                            key={item.key}
                            className='flex items-center gap-3 px-3 py-1.5 text-sm'
                          >
                            <Switch
                              checked={selected.has(item.key)}
                              onCheckedChange={(checked) =>
                                setSelected((current) => {
                                  const next = new Set(current)
                                  if (checked) {
                                    next.add(item.key)
                                  } else {
                                    next.delete(item.key)
                                  }
                                  return next
                                })
                              }
                            />
                            <span className='min-w-0 flex-1 truncate'>{item.chapter.title}</span>
                            {item.chapter.oversized ? (
                              <span className='shrink-0 text-xs text-destructive'>超长</span>
                            ) : (
                              <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                                {item.imageCount > 0 && item.chapter.wordCount === 0
                                  ? `${item.imageCount} 张图`
                                  : item.imageCount > 0
                                    ? `${formatWords(item.chapter.wordCount)} 字 · ${item.imageCount} 图`
                                    : `${formatWords(item.chapter.wordCount)} 字`}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            </>
          ) : null}

          {error ? <p className='text-sm text-destructive'>{error}</p> : null}
          {progress ? (
            <div className='space-y-1'>
              <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
                <div
                  className='h-full rounded-full bg-primary transition-all'
                  style={{
                    width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%`,
                  }}
                />
              </div>
              <p className='text-xs text-muted-foreground tabular-nums'>
                {progress.phase === 'images'
                  ? `正在上传插图 ${progress.done} / ${progress.total} 张…`
                  : `正在导入 ${progress.done} / ${progress.total} 章…`}
              </p>
            </div>
          ) : null}
        </div>

        {source ? (
          <SheetFooter className='border-t px-4 py-3'>
            <Button onClick={onImport} disabled={busy || !canImport}>
              {progress
                ? progress.phase === 'images'
                  ? `上传插图 ${progress.done}/${progress.total}`
                  : `导入中 ${progress.done}/${progress.total}`
                : `导入 ${totalChapters} 章`}
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
