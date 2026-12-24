import { Dialog } from '@base-ui/react/dialog'
import { useHydrated, useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  ChevronDown,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  Loader2,
  Trash2,
  X,
} from 'lucide-react'
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'

import { ConfirmDialog } from '~/components/confirm-dialog'
import { PageHeader } from '~/components/page-header'
import { Button } from '~/components/ui/button'
import { Card, CardContent } from '~/components/ui/card'
import { Label } from '~/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import { Skeleton } from '~/components/ui/skeleton'
import { Switch } from '~/components/ui/switch'
import { Textarea } from '~/components/ui/textarea'
import { toast } from '~/components/ui/toast'
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
import { cn } from '~/lib/utils'

import { deleteImage, generateImage, type GeneratedImage } from '../functions'
import {
  bailianImageSize,
  getImageSizes,
  imageDimensions,
  imageModelIds,
  imageModelLabel,
  imageModels,
  imageSizes,
  imageThumbnailUrl,
  imageUrl,
  normalizeImageOptions,
  referenceImageAccept,
  referenceImageMaxBytes,
  seedreamDimensions,
  seedreamRatios,
  seedreamModel,
  validateImageOptions,
  type GenerateOptions,
  type ImageBackground,
  type ImageFormat,
  type ImageModelId,
  type ImageQuality,
  type ImageSize,
} from '../model'
import { AdvancedOptions, advancedOptions, type AdvancedDraft } from './advanced-options'

type ReferenceImage = { name: string; dataUrl: string }

type StudioPreferences = {
  model?: ImageModelId
  options: Partial<Record<ImageModelId, GenerateOptions>>
}

const providerLabels = {
  ark: '火山方舟',
  openrouter: 'OpenRouter',
  apimart: 'APIMart',
  bailian: '阿里百炼',
}
const preferencesKey = 'image-studio'
const visibleRatioCount = 9
const referenceMimeTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const sizeItems = Object.fromEntries(imageSizes.map((size) => [size, size]))
const qualityItems: Record<ImageQuality, string> = { auto: '自动', low: '低', medium: '中' }
const formatItems: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPG', webp: 'WebP' }
const backgroundItems: Record<ImageBackground, string> = {
  auto: '自动判断',
  transparent: '透明背景',
  opaque: '不透明',
}

function readPreferences(): StudioPreferences {
  const options: StudioPreferences['options'] = {}
  if (typeof window === 'undefined') return { options }
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey) ?? 'null')
    for (const id of imageModelIds) {
      if (saved?.options?.[id]) options[id] = normalizeImageOptions(id, saved.options[id], 0)
    }
    return { model: imageModelIds.find((id) => id === saved?.model), options }
  } catch {
    return { options }
  }
}

/** "1776x2368" → "3:4"，没有记录时返回空 */
function aspectRatio(resolution: string) {
  const preset = seedreamRatios.find(
    (ratio) => ratio !== 'auto' && Object.values(imageDimensions[ratio]).includes(resolution),
  )
  if (preset) return preset
  const match = /^(\d+)x(\d+)$/.exec(resolution)
  if (!match) return ''
  const [w, h] = [Number(match[1]), Number(match[2])]
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const divisor = gcd(w, h)
  return divisor ? `${w / divisor}:${h / divisor}` : ''
}

/** "1776x2368" → { width, height }，没有记录时返回 null；用作 img 的宽高属性预留位置。 */
function dimensions(resolution: string) {
  const match = /^(\d+)x(\d+)$/.exec(resolution)
  return match ? { width: Number(match[1]), height: Number(match[2]) } : null
}

// Seedream 5.5 当前预设按分估算：https://docs.volcengine.com/docs/ark/model-pricing?lang=zh
function estimateCost(size: ImageSize, count: number) {
  const output = size === '2K' ? 23 : 13
  const references = count * 5
  const yuan = (fen: number) => `¥${(fen / 100).toFixed(2)}`
  return { output: yuan(output), references: yuan(references), total: yuan(output + references) }
}

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const { result } = reader
      if (typeof result === 'string') resolve(result)
      else reject(new Error('读取图片失败'))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function restoreOptions(image: GeneratedImage) {
  const id =
    image.model === seedreamModel ? 'seedream-5-5' : imageModelIds.find((id) => id === image.model)
  if (!id) return
  const restored = normalizeImageOptions(
    id,
    image.options ?? {
      size: imageSizes.find((size) => size === image.size),
      aspectRatio: imageModels[id].ratios.find((ratio) => ratio === aspectRatio(image.resolution)),
    },
    0,
  )
  const { seed, width, height, negativePrompt, promptExtend, count, group, ...basic } = restored
  const draft = {
    seed: seed?.toString(),
    width: width?.toString(),
    height: height?.toString(),
    negativePrompt,
    promptExtend,
    count,
    group,
  }
  return { id, basic, draft, prompt: image.prompt }
}

export function ImageStudio({
  images,
  providers,
  reuseId,
}: {
  reuseId?: string
  images: GeneratedImage[]
  providers: Record<(typeof imageModels)[ImageModelId]['provider'], boolean>
}) {
  const generate = useServerFn(generateImage)
  const remove = useServerFn(deleteImage)
  const router = useRouter()
  const [initial] = useState(() => {
    const image = images.find((item) => item.id === reuseId)
    const restored = image && restoreOptions(image)
    return restored && providers[imageModels[restored.id].provider] ? restored : undefined
  })
  const [prompt, setPrompt] = useState(initial?.prompt ?? '')
  const [saved, setPreferences] = useState(() => {
    const saved = readPreferences()
    if (initial) {
      saved.model = initial.id
      saved.options[initial.id] = initial.basic
    }
    return saved
  })
  const preferences: StudioPreferences = useHydrated() ? saved : { options: {} }
  const [showAllRatios, setShowAllRatios] = useState(false)
  const [reading, setReading] = useState(false)
  const [references, setReferences] = useState<ReferenceImage[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Partial<Record<ImageModelId, AdvancedDraft>>>(
    initial ? { [initial.id]: initial.draft } : {},
  )
  const [results, setResults] = useState<GeneratedImage[]>([])
  const [selected, setSelected] = useState<string>()
  const [deleting, setDeleting] = useState<GeneratedImage | null>(null)
  const [deletePending, setDeletePending] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const current = results.find((image) => image.id === selected) ?? results[0]

  const availableModels = imageModelIds.filter((id) => providers[imageModels[id].provider])
  const modelGroups = Map.groupBy(availableModels, (id) => imageModels[id].provider)
  const modelItems = Object.fromEntries(availableModels.map((id) => [id, imageModels[id].label]))
  const model =
    availableModels.find((id) => id === preferences.model) ?? availableModels[0] ?? 'seedream-5-5'
  const config = imageModels[model]
  const { provider, label, ratios, sizes, formats, backgrounds, maxReferences } = config
  const draft = drafts[model] ?? {}
  const custom = draft.width !== undefined
  const options = normalizeImageOptions(
    model,
    { ...preferences.options[model], ...advancedOptions(draft) },
    references.length,
  )
  const { aspectRatio: ratio, size, outputFormat, background, watermark } = options
  const allowedSizes = getImageSizes(model, references.length, options.group)
  const autoSize = config.autoSizeWithRatio && ratio === 'auto'
  const showFormat = formats.length > 1
  const showBackground = backgrounds.length > 0
  const visibleRatios = ratios.filter(
    (item, index) => showAllRatios || index < visibleRatioCount || item === ratio,
  )
  let resolution
  if (ratio !== 'auto') {
    if (provider === 'ark') resolution = seedreamDimensions(ratio, size)
    if (provider === 'bailian') resolution = bailianImageSize(ratio, size)
  }
  const progress =
    provider === 'apimart'
      ? '正在等待 APIMart 返回图片，请勿关闭页面…'
      : '正在生成，通常需要十几秒…'
  const providerConfigured = providers[provider]
  const canAddReferences = !pending && !reading && references.length < maxReferences
  const overLimit = references.length > maxReferences
  let invalid
  try {
    if (!overLimit) validateImageOptions(options, references.length)
  } catch (caught) {
    invalid = caught instanceof Error ? caught.message : '生成参数无效'
  }
  const canGenerate =
    !invalid && providerConfigured && !pending && !reading && !overLimit && prompt.trim().length > 0
  const cost = !custom && model === 'seedream-5-5' ? estimateCost(size, references.length) : null
  const estimatedPrice = cost?.total ?? config.estimatePrice?.(options, references.length)
  const action = options.group
    ? `生成组图 · 最多 ${options.count ?? 1} 张`
    : (options.count ?? 1) > 1
      ? `生成 ${options.count} 张`
      : '生成图片'

  function updateOptions(changes: Partial<GenerateOptions>) {
    const id = changes.model ?? model
    // 参考图只临时限制可用档位，不覆盖文生图时选择的 4K。
    const preferred = normalizeImageOptions(id, { ...preferences.options[id], ...changes }, 0)
    const next = { model: id, options: { ...preferences.options, [id]: preferred } }
    setPreferences(next)
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(next))
    } catch {
      // 存储受限时仍保留本次会话的偏好。
    }
  }

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length + references.length > maxReferences) {
      toast.add({ title: `${label} 最多支持 ${maxReferences} 张参考图`, type: 'error' })
      return
    }
    setError(null)
    setReading(true)
    try {
      const added: ReferenceImage[] = []
      for (const file of files) {
        if (!referenceMimeTypes.has(file.type) || file.size > referenceImageMaxBytes) {
          setError(
            `${file.name} 不是可用的参考图（PNG/JPG/WebP/GIF，单张不超过 ${referenceImageMaxBytes / 1024 / 1024} MB）`,
          )
          continue
        }
        added.push({ name: file.name, dataUrl: await readDataUrl(file) })
      }
      setReferences((current) => [...current, ...added])
    } catch {
      setError('读取图片失败')
    } finally {
      setReading(false)
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canGenerate) return
    setPending(true)
    setError(null)
    try {
      const { records, warning } = await generate({
        data: {
          ...options,
          prompt,
          images: references.map((item) => item.dataUrl),
        },
      })
      setPrompt('')
      setReferences([])
      setResults(records)
      setSelected(undefined)
      if (warning) toast.add({ type: 'info', title: warning })
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '生成失败')
    } finally {
      setPending(false)
    }
  }

  async function onDelete() {
    if (!deleting) return
    setDeletePending(true)
    try {
      await remove({ data: { id: deleting.id } })
      setResults((items) => items.filter((item) => item.id !== deleting.id))
      setDeleting(null)
      await router.invalidate()
    } catch (caught) {
      toast.add({
        title: '删除失败',
        description: caught instanceof Error ? caught.message : undefined,
        type: 'error',
      })
    } finally {
      setDeletePending(false)
    }
  }

  function reuse(image: GeneratedImage) {
    const restored = restoreOptions(image)
    if (!restored) return
    updateOptions(restored.basic)
    setDrafts((prev) => ({ ...prev, [restored.id]: restored.draft }))
    setPrompt(image.prompt)
    setError(null)
  }

  useEffect(() => {
    if (!reuseId) return
    const image = images.find((item) => item.id === reuseId)
    if (!initial) toast.add({ type: 'error', title: '历史记录不存在或模型不可用' })
    else
      toast.add({
        type: 'info',
        title: image?.options
          ? '已复用参数，参考图需重新添加'
          : '旧记录仅恢复提示词和可识别的基础参数',
      })
    void router.navigate({ to: '/images', search: {}, replace: true })
  }, [reuseId, initial, images, router])

  return (
    <div className='flex min-h-full flex-col'>
      <PageHeader title='AI 生图' description={providerConfigured ? label : '未配置生图服务'} />
      <div className='grid flex-1 items-start gap-4 p-4 md:px-6 lg:grid-cols-[340px_minmax(0,1fr)]'>
        <Card className='lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-6rem)]'>
          <CardContent className='flex min-h-0 flex-col overflow-y-auto overscroll-contain'>
            <form className='flex min-h-0 flex-col gap-4' onSubmit={onSubmit}>
              <div className='flex shrink-0 flex-col gap-2'>
                <Label htmlFor='image-prompt'>画面描述</Label>
                <Textarea
                  id='image-prompt'
                  required
                  placeholder='描述想要的画面；不指定比例时由模型自行判断'
                  className='field-sizing-fixed h-40 resize-none overflow-y-auto overscroll-contain'
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='image-model'>模型</Label>
                <Select<ImageModelId>
                  disabled={!providerConfigured}
                  value={providerConfigured ? model : null}
                  onValueChange={(value) => value && updateOptions({ model: value })}
                  items={modelItems}
                >
                  <SelectTrigger id='image-model' className='w-full'>
                    <SelectValue placeholder='请先配置 API Key' />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from(modelGroups, ([provider, ids]) => (
                      <SelectGroup key={provider}>
                        <SelectLabel>{providerLabels[provider]}</SelectLabel>
                        {ids.map((id) => (
                          <SelectItem key={id} value={id}>
                            {imageModels[id].label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!custom && (
                <fieldset className='space-y-2'>
                  <legend className='flex w-full items-center justify-between text-sm font-medium'>
                    图片比例
                    {(autoSize || resolution) && (
                      <span className='text-xs font-normal text-muted-foreground tabular-nums'>
                        {autoSize ? '分辨率由模型决定' : resolution?.replace(/[*x]/, ' × ')}
                      </span>
                    )}
                    {ratios.length > visibleRatioCount && (
                      <Button
                        type='button'
                        size='xs'
                        variant='ghost'
                        aria-expanded={showAllRatios}
                        onClick={() => setShowAllRatios(!showAllRatios)}
                      >
                        {showAllRatios ? '收起' : '更多比例'}
                        <ChevronDown
                          data-icon='inline-end'
                          className={cn(showAllRatios && 'rotate-180')}
                        />
                      </Button>
                    )}
                  </legend>
                  <div className='grid grid-cols-3 gap-1.5'>
                    {visibleRatios.map((item) => {
                      const [w, h] = item === 'auto' ? [1, 1] : item.split(':').map(Number)
                      return (
                        <Button
                          key={item}
                          type='button'
                          variant='outline'
                          size='sm'
                          aria-pressed={ratio === item}
                          className='gap-2 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary dark:aria-pressed:bg-primary/15'
                          onClick={() => updateOptions({ aspectRatio: item })}
                        >
                          <span className='grid size-4 place-items-center'>
                            <span
                              aria-hidden
                              className={cn(
                                'rounded-[2px] border border-current',
                                item === 'auto' && 'border-dashed',
                              )}
                              style={{
                                width: (16 * w) / Math.max(w, h),
                                height: (16 * h) / Math.max(w, h),
                              }}
                            />
                          </span>
                          {item === 'auto' ? '自动' : item}
                        </Button>
                      )
                    })}
                  </div>
                </fieldset>
              )}
              {!custom && !autoSize && sizes.length > 1 && (
                <div className='flex flex-col gap-2'>
                  <Label htmlFor='image-size'>分辨率</Label>
                  <Select<ImageSize>
                    value={size}
                    onValueChange={(value) => value && updateOptions({ size: value })}
                    items={sizeItems}
                  >
                    <SelectTrigger id='image-size' className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {sizes.map((item) => (
                          <SelectItem
                            key={item}
                            value={item}
                            disabled={!allowedSizes.includes(item)}
                          >
                            {item}
                            {model === 'seedream-5-5' && item === '2K' ? '（推荐）' : ''}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {sizes.includes('4K') && !allowedSizes.includes('4K') && (
                    <p className='text-xs text-muted-foreground'>使用参考图或组图时不支持 4K。</p>
                  )}
                </div>
              )}
              {config.qualities && (
                <div className='flex flex-col gap-2'>
                  <Label htmlFor='image-quality'>画质</Label>
                  <Select<ImageQuality>
                    value={options.quality ?? 'auto'}
                    onValueChange={(quality) => quality && updateOptions({ quality })}
                    items={qualityItems}
                  >
                    <SelectTrigger id='image-quality' className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {config.qualities.map((item) => (
                          <SelectItem key={item} value={item}>
                            {qualityItems[item]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              )}
              {(showFormat || showBackground) && (
                <div className={cn('grid gap-3', showFormat && showBackground && 'grid-cols-2')}>
                  {showFormat && (
                    <div className='flex flex-col gap-2'>
                      <Label htmlFor='image-format'>输出格式</Label>
                      <Select<ImageFormat>
                        value={outputFormat}
                        onValueChange={(value) => value && updateOptions({ outputFormat: value })}
                        items={formatItems}
                      >
                        <SelectTrigger id='image-format' className='w-full'>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {formats.map((item) => (
                              <SelectItem
                                key={item}
                                value={item}
                                disabled={item !== 'png' && background === 'transparent'}
                              >
                                {formatItems[item]}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {showBackground && (
                    <div className='flex flex-col gap-2'>
                      <Label htmlFor='image-background'>背景</Label>
                      <Select<ImageBackground>
                        value={background}
                        onValueChange={(value) => value && updateOptions({ background: value })}
                        items={backgroundItems}
                      >
                        <SelectTrigger id='image-background' className='w-full'>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {backgrounds.map((item) => (
                              <SelectItem key={item} value={item}>
                                {backgroundItems[item]}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}
              {background === 'transparent' ? (
                <p className='text-xs text-muted-foreground'>
                  透明背景只支持 PNG，输出格式已自动切换。
                </p>
              ) : null}
              {config.watermark && (
                <div className='flex items-center justify-between'>
                  <Label htmlFor='image-watermark'>水印</Label>
                  <Switch
                    id='image-watermark'
                    checked={watermark}
                    onCheckedChange={(value) => updateOptions({ watermark: value })}
                  />
                </div>
              )}
              <div className='space-y-2'>
                <div className='flex items-center justify-between gap-2'>
                  <Label htmlFor='image-references' className='text-xs text-muted-foreground'>
                    参考图（可选，{references.length}/{maxReferences}）
                  </Label>
                  <Button
                    type='button'
                    size='xs'
                    variant='outline'
                    disabled={!canAddReferences}
                    onClick={() => fileInput.current?.click()}
                  >
                    添加图片
                  </Button>
                </div>
                <input
                  ref={fileInput}
                  id='image-references'
                  type='file'
                  disabled={!canAddReferences}
                  accept={referenceImageAccept}
                  multiple
                  className='hidden'
                  onChange={onFiles}
                />
                {overLimit && (
                  <p role='alert' className='text-sm text-destructive'>
                    {label} 最多支持 {maxReferences} 张参考图，请移除{' '}
                    {references.length - maxReferences} 张或切换模型。
                  </p>
                )}
                {references.length ? (
                  <ul className='flex gap-2 overflow-x-auto p-1'>
                    {references.map((item, index) => (
                      <li
                        key={`${item.name}-${index}`}
                        className='relative size-16 shrink-0 overflow-hidden rounded-lg ring-1 ring-foreground/10'
                      >
                        <img
                          src={item.dataUrl}
                          alt={item.name}
                          className='size-full object-cover'
                        />
                        <button
                          type='button'
                          aria-label={`移除 ${item.name}`}
                          className='absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-background/80 text-foreground'
                          onClick={() =>
                            setReferences((current) => current.filter((_, i) => i !== index))
                          }
                        >
                          <X className='size-3' />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              {provider === 'apimart' && (
                <p className='text-xs text-muted-foreground'>
                  每次生成 1 张 WebP。可用 @Image1、@Image2 引用参考图。
                  {custom && '自定义宽高会分别向上对齐至 16 的倍数。'}
                </p>
              )}
              <AdvancedOptions
                options={options}
                draft={draft}
                referenceCount={references.length}
                onChange={(changes) => {
                  setError(null)
                  setDrafts((prev) => ({ ...prev, [model]: { ...prev[model], ...changes } }))
                }}
              />
              {invalid && (
                <p role='alert' className='text-sm text-destructive'>
                  {invalid}
                </p>
              )}
              {!providerConfigured ? (
                <p className='text-sm text-muted-foreground'>
                  请先在设置页配置生图服务的 API Key，再选择已配置的模型。
                </p>
              ) : null}
              {error ? (
                <div role='alert' className='text-sm wrap-anywhere text-destructive'>
                  {error.includes('OutputImageSensitiveContentDetected') ? (
                    <>
                      生成的图片未通过方舟内容审核，请调整画面描述后重试。
                      <details className='mt-1 text-xs text-muted-foreground'>
                        <summary className='cursor-pointer'>错误详情</summary>
                        {error}
                      </details>
                    </>
                  ) : (
                    error
                  )}
                </div>
              ) : null}
              <Tooltip>
                <TooltipTrigger render={<span />} className='block' disabled={pending || !cost}>
                  <Button
                    type='submit'
                    disabled={!canGenerate}
                    className='w-full bg-brand text-brand-foreground tabular-nums hover:bg-brand/90'
                  >
                    {pending ? <Loader2 className='animate-spin' /> : null}
                    {pending
                      ? progress
                      : estimatedPrice
                        ? `${action} · 约 ${estimatedPrice}`
                        : action}
                  </Button>
                </TooltipTrigger>
                {cost ? (
                  <TooltipContent className='flex-col items-stretch p-3 tabular-nums'>
                    <span className='flex justify-between gap-6'>
                      生成费用（{size}）<span>{cost.output}</span>
                    </span>
                    <span className='flex justify-between gap-6'>
                      参考图（{references.length} 张）<span>{cost.references}</span>
                    </span>
                    <span className='flex justify-between border-t border-current/20 pt-1.5 font-medium'>
                      单张预估<span>{cost.total}</span>
                    </span>
                    <span className='opacity-75'>按公开单价估算，以实际账单为准</span>
                  </TooltipContent>
                ) : null}
              </Tooltip>
            </form>
          </CardContent>
        </Card>

        <div className='min-w-0'>
          {pending ? (
            <div className='space-y-2'>
              <Skeleton className='aspect-[4/3] w-full rounded-xl' />
              <p className='text-center text-sm text-muted-foreground'>{progress}</p>
            </div>
          ) : current ? (
            <div className='space-y-3'>
              <ResultView key={current.id} image={current} onReuse={reuse} onDelete={setDeleting} />
              {results.length > 1 && (
                <div className='flex flex-wrap gap-2'>
                  {results.map((item, index) => (
                    <button
                      key={item.id}
                      type='button'
                      onClick={() => setSelected(item.id)}
                      aria-label={`查看第 ${index + 1} 张`}
                      aria-pressed={current.id === item.id}
                      className='size-16 overflow-hidden rounded-lg aria-pressed:ring-2 aria-pressed:ring-primary'
                    >
                      <ThumbnailImage image={item} className='size-full object-cover' />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <EmptyState text='生成结果会显示在这里，描述一个画面开始生成。' />
          )}
        </div>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title='删除图片'
        description='删除后无法恢复，确定删除这张图片吗？'
        pending={deletePending}
        onConfirm={onDelete}
      />
    </div>
  )
}

export function ImageHistory({ images }: { images: GeneratedImage[] }) {
  const router = useRouter()
  const [preview, setPreview] = useState<GeneratedImage | null>(null)
  async function copyPrompt(image: GeneratedImage) {
    try {
      await navigator.clipboard.writeText(image.prompt)
      toast.add({ title: '已复制提示词', type: 'success' })
    } catch {
      toast.add({ title: '复制失败，请手动选择提示词', type: 'error' })
    }
  }

  return (
    <div className='flex min-h-full flex-col'>
      <PageHeader title='历史任务' description='AI 生图' />
      <div className='p-4 md:px-6'>
        {images.length === 0 ? (
          <EmptyState text='还没有历史任务。' />
        ) : (
          <ul className='columns-2 gap-3 sm:columns-3 xl:columns-4 2xl:columns-5'>
            {images.map((image) => {
              const ratio = aspectRatio(image.resolution)
              return (
                <li key={image.id} className='group relative mb-3 break-inside-avoid'>
                  <ThumbnailImage
                    image={image}
                    className='h-auto w-full rounded-xl ring-1 ring-foreground/10'
                  />
                  <button
                    type='button'
                    aria-label='查看大图'
                    className='absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                    aria-haspopup='dialog'
                    onClick={() => setPreview(image)}
                  />
                  <div className='pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-2 rounded-b-xl bg-gradient-to-t from-black/70 to-transparent p-2 pt-8 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100'>
                    {ratio ? (
                      <span className='rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white'>
                        {ratio}
                      </span>
                    ) : null}
                    <Button
                      size='xs'
                      variant='secondary'
                      className='ms-auto group-focus-within:pointer-events-auto group-hover:pointer-events-auto'
                      onClick={() => copyPrompt(image)}
                    >
                      <Copy />
                      复制
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <Dialog.Root
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null)
        }}
      >
        {preview && (
          <Dialog.Portal>
            <Dialog.Popup className='dark fixed inset-0 z-50 flex h-dvh flex-col bg-neutral-950 text-neutral-100 outline-none md:flex-row'>
              <div className='flex min-h-0 min-w-0 flex-1 items-center justify-center p-3 md:p-8'>
                <FullImage
                  image={preview}
                  alt='生成图片预览'
                  className='max-h-full w-auto max-w-full rounded-lg object-contain shadow-2xl ring-1 ring-white/10'
                />
              </div>
              <div className='flex max-h-[52dvh] flex-col border-t border-white/10 bg-neutral-900 md:max-h-none md:w-84 md:border-t-0 md:border-l xl:w-96'>
                <div className='flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-2 md:px-6 md:py-4'>
                  <Dialog.Title className='text-sm font-medium tracking-wide'>
                    图片详情
                  </Dialog.Title>
                  <Dialog.Close
                    render={
                      <Button
                        size='icon'
                        variant='ghost'
                        className='rounded-full text-neutral-400 hover:bg-white/10 hover:text-white'
                        aria-label='关闭预览'
                      />
                    }
                  >
                    <X />
                  </Dialog.Close>
                </div>
                <div className='overflow-y-auto overscroll-contain px-5 pb-5 md:px-6'>
                  <dl className='grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 py-4 text-sm md:py-6'>
                    <dt className='text-neutral-400'>模型</dt>
                    <dd className='text-right font-medium wrap-anywhere'>
                      {imageModelLabel(preview.model)}
                    </dd>
                    <dt className='text-neutral-400'>尺寸</dt>
                    <dd className='text-right font-mono text-xs text-neutral-200'>
                      {[
                        preview.size,
                        aspectRatio(preview.resolution),
                        preview.resolution.replace('x', ' × '),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  </dl>
                  <Button
                    className='h-10 w-full bg-neutral-100 text-neutral-950 hover:bg-white'
                    onClick={() =>
                      router.navigate({ to: '/images', search: { reuse: preview.id } })
                    }
                  >
                    <CopyPlus />
                    复用参数
                  </Button>
                  <Button
                    variant='ghost'
                    className='mt-2 w-full'
                    onClick={() => copyPrompt(preview)}
                  >
                    <Copy />
                    复制提示词
                  </Button>
                  <div className='mt-2 flex justify-end gap-1 text-neutral-300'>
                    <ImageLinks image={preview} />
                  </div>
                  <details className='group mt-4 border-t border-white/10 text-sm'>
                    <summary className='flex cursor-pointer list-none items-center justify-between py-4 text-neutral-300 hover:text-white [&::-webkit-details-marker]:hidden'>
                      <span className='group-open:hidden'>查看提示词</span>
                      <span className='hidden group-open:inline'>收起提示词</span>
                      <ChevronDown className='size-4 text-neutral-400 transition-transform group-open:rotate-180' />
                    </summary>
                    <p className='text-sm leading-7 wrap-anywhere whitespace-pre-wrap text-neutral-300'>
                      {preview.prompt}
                    </p>
                  </details>
                </div>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        )}
      </Dialog.Root>
    </div>
  )
}

function ImageLinks({ image }: { image: GeneratedImage }) {
  const url = imageUrl(image.id)
  return (
    <>
      {' '}
      <Button
        size='icon-sm'
        variant='ghost'
        title='新窗口打开'
        render={<a href={url} target='_blank' rel='noreferrer' aria-label='新窗口打开' />}
      >
        <ExternalLink />
      </Button>
      <Button
        size='icon-sm'
        variant='ghost'
        title='下载'
        render={<a href={url} download={image.id} aria-label='下载' />}
      >
        <Download />
      </Button>
    </>
  )
}

type ImageActionsProps = {
  image: GeneratedImage
  onReuse: (image: GeneratedImage) => void
  onDelete: (image: GeneratedImage) => void
}

/**
 * 网格里只加载缩略图；缩略图拿不到（如未配置 Images 绑定）时改用原图。
 * SSR 下图片的 error 事件可能早于水合触发，所以挂载后还要检查一次是否已经加载失败。
 */
function ThumbnailImage({ image, className }: { image: GeneratedImage; className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <img
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true)
      }}
      src={failed ? imageUrl(image.id) : imageThumbnailUrl(image.id)}
      alt={image.prompt}
      {...dimensions(image.resolution)}
      loading='lazy'
      decoding='async'
      className={className}
      onError={() => setFailed(true)}
    />
  )
}

/**
 * 查看大图：原图加载完成前先用缩略图铺底（背景图随同一尺寸的盒子缩放），
 * 原图只在打开时才开始请求。宽高属性让盒子在原图到达前就有正确的比例。
 */
function FullImage({
  image,
  alt,
  className,
}: {
  image: GeneratedImage
  alt: string
  className?: string
}) {
  return (
    <img
      src={imageUrl(image.id)}
      alt={alt}
      {...dimensions(image.resolution)}
      decoding='async'
      className={cn('h-auto w-auto bg-contain bg-center bg-no-repeat', className)}
      style={{ backgroundImage: `url("${imageThumbnailUrl(image.id)}")` }}
    />
  )
}

function ResultView({ image, onReuse, onDelete }: ImageActionsProps) {
  return (
    <Card className='overflow-hidden'>
      <div className='flex items-center justify-center bg-muted/40 p-3 sm:p-4'>
        <FullImage
          image={image}
          alt={image.prompt}
          className='max-h-[calc(100dvh-19rem)] w-auto max-w-full rounded-md object-contain'
        />
      </div>
      <CardContent>
        <ImageActions image={image} onReuse={onReuse} onDelete={onDelete} />
      </CardContent>
    </Card>
  )
}

function ImageActions({ image, onReuse, onDelete }: ImageActionsProps) {
  return (
    <div className='flex flex-wrap items-center gap-1'>
      <Button size='sm' variant='ghost' onClick={() => onReuse(image)}>
        <CopyPlus />
        复用参数
      </Button>
      <ImageLinks image={image} />
      <Button
        size='icon-sm'
        variant='ghost'
        title='删除'
        aria-label='删除'
        onClick={() => onDelete(image)}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className='flex min-h-64 items-center justify-center rounded-xl border border-dashed border-border/60 text-sm text-muted-foreground'>
      {text}
    </div>
  )
}
