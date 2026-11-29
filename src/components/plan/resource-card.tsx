import { ArrowUpRight } from 'lucide-react'
import { type CSSProperties, useEffect, useRef, useState } from 'react'

import { sendGTMEvent } from '~/lib/analytics'
import { cn } from '~/lib/utils'

type IconStage = 'proxy' | 'direct' | 'failed'

const nextStage = (stage: IconStage): IconStage => (stage === 'proxy' ? 'direct' : 'failed')

const MONOGRAM_GRADIENTS = [
  'from-indigo-500/25 to-violet-500/25 text-indigo-300 ring-indigo-500/25',
  'from-sky-500/25 to-cyan-500/25 text-sky-300 ring-sky-500/25',
  'from-emerald-500/25 to-teal-500/25 text-emerald-300 ring-emerald-500/25',
  'from-amber-500/25 to-orange-500/25 text-amber-300 ring-amber-500/25',
  'from-rose-500/25 to-pink-500/25 text-rose-300 ring-rose-500/25',
] as const

function hashTitle(text: string) {
  let hash = 0
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % MONOGRAM_GRADIENTS.length
}

export function ResourceCard({
  title,
  description,
  tags,
  href,
  icon,
  index = 0,
  activeTag,
  onTagClick,
}: {
  /** 资源标题 */
  title: string
  description: string
  tags: string[]
  href: string
  icon?: string
  index?: number
  activeTag?: string | null
  onTagClick?: (tag: string) => void
}) {
  return (
    <div
      style={{ '--stagger': Math.min(index, 14) } as CSSProperties}
      className='animate-enter group relative h-full'
    >
      <a
        href={href}
        target='_blank'
        rel='noreferrer'
        onClick={() => sendGTMEvent({ event: 'link_click', value: href })}
        className='card-surface card-interactive flex h-full items-start gap-3.5 rounded-xl border border-border/70 p-4 hover:border-brand/40'
      >
        <ResourceIcon src={icon || `${href}favicon.ico`} title={title} />
        <div className='min-w-0 flex-1 space-y-2'>
          <div className='flex items-center gap-1.5'>
            <span className='truncate text-sm font-semibold tracking-tight text-foreground transition-colors group-hover:text-brand'>
              {title}
            </span>
            <ArrowUpRight className='size-3.5 shrink-0 text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand group-hover:opacity-100' />
          </div>
          {tags.length > 0 ? (
            <div className='flex flex-wrap gap-1.5'>
              {tags.map((tag) => {
                const selected = activeTag === tag
                return onTagClick ? (
                  <button
                    key={tag}
                    type='button'
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      onTagClick(tag)
                    }}
                    className={cn(
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                      selected
                        ? 'border-brand/40 bg-brand/20 text-brand'
                        : 'border-border/60 bg-secondary/70 text-secondary-foreground hover:border-brand/40 hover:text-brand',
                    )}
                  >
                    {tag}
                  </button>
                ) : (
                  <span
                    key={tag}
                    className='inline-flex items-center rounded-full border border-border/60 bg-secondary/70 px-2 py-0.5 text-[11px] font-medium text-secondary-foreground'
                  >
                    {tag}
                  </span>
                )
              })}
            </div>
          ) : null}
          <p className='line-clamp-2 text-xs leading-relaxed text-muted-foreground'>
            {description}
          </p>
        </div>
      </a>
    </div>
  )
}

/** 图标先经 Worker 代取，代取失败再让浏览器直连；仍失败时优雅降级为首字渐变徽标。 */
function ResourceIcon({ src, title }: { src: string; title: string }) {
  const [stage, setStage] = useState<IconStage>('proxy')

  if (stage === 'failed') {
    const gradient = MONOGRAM_GRADIENTS[hashTitle(title)]
    return (
      <div
        aria-hidden='true'
        className={cn(
          'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-semibold ring-1 transition-transform duration-200 group-hover:scale-105',
          gradient,
        )}
      >
        {title.trim().charAt(0).toUpperCase() || '?'}
      </div>
    )
  }

  return (
    <IconImage
      key={stage}
      src={stage === 'direct' ? src : `/icon?src=${encodeURIComponent(src)}`}
      onError={() => setStage(nextStage(stage))}
    />
  )
}

function IconImage({ src, onError }: { src: string; onError: () => void }) {
  const ref = useRef<HTMLImageElement>(null)

  // 图片可能在 hydration 之前就已加载失败，那时 onError 还没挂上，所以挂载后再检查一次
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth === 0) {
      onError()
    }
  }, [onError])

  return (
    <div className='mt-0.5 flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/80 p-1.5 ring-1 ring-white/8 transition-transform duration-200 group-hover:scale-105'>
      <img
        ref={ref}
        src={src}
        alt=''
        width={28}
        height={28}
        loading='lazy'
        decoding='async'
        referrerPolicy='no-referrer'
        className='size-7 rounded-sm object-contain'
        onError={onError}
      />
    </div>
  )
}
