import { BookOpen } from 'lucide-react'
import { useState } from 'react'

import { cn } from '~/lib/utils'

const COVER_PALETTES = [
  'from-indigo-950 via-slate-900 to-violet-950 text-indigo-100 ring-indigo-400/20',
  'from-emerald-950 via-teal-950 to-slate-900 text-emerald-100 ring-emerald-400/20',
  'from-amber-950 via-stone-900 to-orange-950 text-amber-100 ring-amber-400/20',
  'from-rose-950 via-zinc-900 to-fuchsia-950 text-rose-100 ring-rose-400/20',
  'from-sky-950 via-slate-900 to-cyan-950 text-sky-100 ring-sky-400/20',
  'from-violet-950 via-zinc-900 to-purple-950 text-violet-100 ring-violet-400/20',
] as const

function hashName(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % COVER_PALETTES.length
}

export function NovelCover({
  src,
  name,
  className,
}: {
  src: string | null
  name: string
  className?: string
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = src != null && failedSrc === src

  // 没填封面或图片挂了，生成带书脊质感与渐变背景的文字封面，列表不会跳动
  if (!src || failed) {
    const palette = COVER_PALETTES[hashName(name || 'novel')]
    return (
      <div
        className={cn(
          'relative flex aspect-3/4 flex-col justify-between overflow-hidden rounded-xl bg-gradient-to-br p-3.5 shadow-md ring-1 select-none',
          palette,
          className,
        )}
      >
        {/* 左侧书脊高光与折痕 */}
        <div
          aria-hidden='true'
          className='pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/40 via-white/10 to-transparent'
        />
        <div
          aria-hidden='true'
          className='pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,255,255,0.12),transparent_55%)]'
        />
        <div className='relative flex items-center justify-between opacity-60'>
          <BookOpen className='size-3.5' />
          <span className='h-px w-6 bg-current opacity-40' />
        </div>
        <div className='relative my-auto py-1 pl-1'>
          <p className='line-clamp-3 font-serif text-sm leading-snug font-semibold tracking-wide'>
            {name}
          </p>
        </div>
        <div className='relative h-px w-full bg-gradient-to-r from-white/25 to-transparent' />
      </div>
    )
  }

  return (
    <div
      className={cn(
        'relative aspect-3/4 overflow-hidden rounded-xl bg-muted shadow-md ring-1 ring-white/10',
        className,
      )}
    >
      <img
        src={src}
        alt={`${name}的封面`}
        loading='lazy'
        decoding='async'
        referrerPolicy='no-referrer'
        onError={() => setFailedSrc(src)}
        className='size-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105'
      />
      {/* 模拟实体书脊微弱光影 */}
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/35 via-white/15 to-transparent'
      />
    </div>
  )
}
