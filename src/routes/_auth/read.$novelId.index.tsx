import { createFileRoute, Link, useLoaderData, useNavigate } from '@tanstack/react-router'
import { BookOpen, Loader2 } from 'lucide-react'
import { useEffect } from 'react'

import { Button } from '~/components/ui/button'
import { readingOrder } from '~/lib/novel-utils'

export const Route = createFileRoute('/_auth/read/$novelId/')({
  component: StartPage,
})

function StartPage() {
  const detail = useLoaderData({ from: '/_auth/read/$novelId' })
  const navigate = useNavigate()

  // 上次读到哪记在浏览器里，服务端拿不到，所以挂载后再决定打开哪一章
  useEffect(() => {
    const order = readingOrder(detail)
    if (order.length === 0) {
      return
    }
    const last = localStorage.getItem(`novel:last:${detail.id}`)
    const target = order.find((chapter) => chapter.id === last) ?? order[0]
    void navigate({
      to: '/read/$novelId/$chapterId',
      params: { novelId: detail.id, chapterId: target.id },
      replace: true,
    })
  }, [detail, navigate])

  if (detail.chapterCount > 0) {
    return (
      <div className='flex min-h-svh flex-col items-center justify-center gap-3 bg-background p-6 text-center'>
        <div className='flex size-12 items-center justify-center rounded-2xl bg-brand/15 text-brand ring-1 ring-brand/25'>
          <Loader2 className='size-5 animate-spin' />
        </div>
        <p className='text-sm font-medium text-foreground'>正在打开《{detail.name}》…</p>
        <p className='text-xs text-muted-foreground'>正在定位到上次阅读进度</p>
      </div>
    )
  }

  return (
    <div className='flex min-h-svh flex-col items-center justify-center gap-3 bg-background p-6 text-center'>
      <div className='flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground'>
        <BookOpen className='size-7' />
      </div>
      <p className='text-base font-semibold'>《{detail.name}》还没有章节</p>
      <p className='text-xs text-muted-foreground'>先去添加或导入章节，再开始沉浸阅读。</p>
      <Button
        size='sm'
        className='mt-2 bg-brand text-brand-foreground hover:bg-brand/90'
        render={<Link to='/novels/$novelId' params={{ novelId: detail.id }} />}
      >
        去添加章节
      </Button>
    </div>
  )
}
