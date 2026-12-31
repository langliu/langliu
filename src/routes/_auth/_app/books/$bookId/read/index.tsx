import { createFileRoute, Link, redirect, useLoaderData, useNavigate } from '@tanstack/react-router'
import { BookOpen, Loader2 } from 'lucide-react'
import { useEffect } from 'react'

import { Button } from '~/components/ui/button'
import { getReadingTarget } from '~/features/books/functions'
import { readingOrder } from '~/features/books/model'

export const Route = createFileRoute('/_auth/_app/books/$bookId/read/')({
  loader: async ({ params }) => {
    const chapterId = await getReadingTarget({ data: { bookId: params.bookId } })
    if (chapterId) {
      throw redirect({
        to: '/books/$bookId/read/$chapterId',
        params: { bookId: params.bookId, chapterId },
      })
    }
    return null
  },
  component: StartPage,
})

function StartPage() {
  const detail = useLoaderData({ from: '/_auth/_app/books/$bookId' })
  const navigate = useNavigate()

  // 云端还没有记录时，兼容读取浏览器本地旧进度，否则从第一章开始
  useEffect(() => {
    const order = readingOrder(detail)
    if (order.length === 0) {
      return
    }
    const last = localStorage.getItem(`novel:last:${detail.id}`)
    const target = order.find((chapter) => chapter.id === last) ?? order[0]
    void navigate({
      to: '/books/$bookId/read/$chapterId',
      params: { bookId: detail.id, chapterId: target.id },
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
        render={<Link to='/books/$bookId' params={{ bookId: detail.id }} />}
      >
        去添加章节
      </Button>
    </div>
  )
}
