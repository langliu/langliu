import { lazy, memo, Suspense } from 'react'

import { readTaskDescription } from '../description'
import { isPlanImageUrl } from '../images'

const ReactMarkdown = lazy(() => import('react-markdown'))

export const descriptionStyles =
  'min-w-0 space-y-2.5 text-sm leading-relaxed wrap-anywhere [&_h2]:pt-1 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:tracking-tight [&_h3]:pt-0.5 [&_h3]:font-semibold [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_li]:my-0.5 [&_blockquote]:border-l-2 [&_blockquote]:border-brand/50 [&_blockquote]:bg-muted/30 [&_blockquote]:py-1 [&_blockquote]:pr-3 [&_blockquote]:pl-3 [&_blockquote]:rounded-r-md [&_blockquote]:text-muted-foreground [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border/70 [&_pre]:bg-muted/60 [&_pre]:p-3 [&_code]:rounded-sm [&_code]:bg-muted/80 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-2 [&_hr]:border-border [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg [&_img]:border [&_img]:border-border/60'

export const TaskDescription = memo(function TaskDescription({ value }: { value: string }) {
  const { markdown, text } = readTaskDescription(value)
  if (!markdown || !text) {
    return (
      <p className='text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground'>
        {text || '暂无描述'}
      </p>
    )
  }
  return (
    <div className={descriptionStyles}>
      <Suspense fallback={<output className='text-muted-foreground'>正在加载描述…</output>}>
        <ReactMarkdown
          skipHtml
          components={{
            img: ({ src, alt }) =>
              isPlanImageUrl(src) ? (
                <img src={src} alt={alt ?? '任务图片'} loading='lazy' decoding='async' />
              ) : null,
          }}
        >
          {text}
        </ReactMarkdown>
      </Suspense>
    </div>
  )
})
