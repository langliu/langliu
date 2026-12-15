import type { ReactNode } from 'react'

import { Separator } from '~/components/ui/separator'
import { SidebarTrigger } from '~/components/ui/sidebar'

/** 主内容区顶栏：保留侧栏折叠按钮、标题、副标题和右侧操作区。 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className='sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-background/75 px-4 backdrop-blur-xl supports-backdrop-filter:bg-background/65 md:px-6'>
      <div className='flex min-w-0 items-center gap-2.5'>
        <SidebarTrigger className='text-muted-foreground transition-colors hover:text-foreground' />
        <Separator orientation='vertical' className='h-4 bg-border/70' />
        <div className='flex min-w-0 items-center gap-2.5'>
          <h1 className='truncate text-sm font-semibold tracking-tight text-foreground'>{title}</h1>
          {description ? (
            <span className='hidden truncate rounded-full border border-border/60 bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums sm:inline-flex'>
              {description}
            </span>
          ) : null}
        </div>
      </div>
      {actions ? <div className='flex shrink-0 items-center gap-2'>{actions}</div> : null}
    </header>
  )
}
