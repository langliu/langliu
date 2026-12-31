import { createFileRoute, Link, useLoaderData } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronRight,
  Circle,
  Compass,
  Images,
  ListChecks,
  Rss,
  SlidersHorizontal,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { getDashboardData } from '~/app/dashboard-data'
import { readLayout, saveLayout, sections, type Section, type Layout } from '~/app/dashboard-layout'
import { PageHeader } from '~/components/page-header'
import { Button } from '~/components/ui/button'
import { Card, CardContent } from '~/components/ui/card'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '~/components/ui/sheet'
import { Switch } from '~/components/ui/switch'
import { toast } from '~/components/ui/toast'
import { BookCover } from '~/features/books/components/book-cover'
import { SitePin, trackVisit } from '~/features/nav/components/site-pin'
import { frequentSites } from '~/features/nav/frequent'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/_auth/_app/dashboard')({
  // Task dates are calendar dates in the reader's timezone, not Worker UTC.
  ssr: false,
  loader: async () => {
    const now = new Date()
    const today = new Intl.DateTimeFormat('sv-SE').format(now)
    return { today, hour: now.getHours(), ...(await getDashboardData({ data: today })) }
  },
  head: () => ({ meta: [{ title: '个人工作台' }] }),
  component: Dashboard,
})

const icons = { tasks: ListChecks, reading: BookOpen, rss: Rss, sites: Compass, images: Images }
const row =
  'flex min-w-0 items-center gap-3 rounded-lg p-2 text-sm transition-colors hover:bg-muted focus-visible:bg-muted'
const more = 'flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground'

function Dashboard() {
  const { email, ownerId, navHome } = Route.useRouteContext()
  const { board, books } = useLoaderData({ from: '/_auth/_app' })
  const { tasks, articles, unread, feedCount, images, today, hour, siteScores } =
    Route.useLoaderData()
  const [layout, setLayout] = useState(() => readLayout(ownerId, navHome))
  const [editing, setEditing] = useState(false)
  const sites = frequentSites(board, siteScores)
  const reading = books
    .filter((book) => book.readingProgress)
    .sort((a, b) => (b.readingProgress?.updatedAt ?? 0) - (a.readingProgress?.updatedAt ?? 0))
    .slice(0, 2)
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'
  const visible = layout.order.filter((key) => !layout.hidden.includes(key))
  const panels: Record<Section, { link: ReactNode; content: ReactNode; empty: string }> = {
    tasks: {
      link: (
        <Link className={more} to='/plan'>
          全部任务
          <ChevronRight className='size-3.5' />
        </Link>
      ),
      empty: '没有今天到期或逾期的任务',
      content:
        tasks.length > 0 &&
        tasks.map((task) => (
          <Link
            className={row}
            key={task.id}
            to='/plan'
            search={{ project: task.projectId, task: task.id }}
          >
            <Circle className='size-3.5 shrink-0 text-muted-foreground' />
            <span className='min-w-0 flex-1'>
              <span className='block truncate'>{task.title}</span>
              <span className='block truncate text-xs text-muted-foreground'>{task.project}</span>
            </span>
            <span
              className={cn(
                'text-xs tabular-nums',
                task.dueDate === today ? 'text-muted-foreground' : 'text-amber-500',
              )}
            >
              {task.dueDate === today ? '今天' : `逾期 · ${task.dueDate?.slice(5)}`}
            </span>
          </Link>
        )),
    },
    reading: {
      link: (
        <Link className={more} to='/books'>
          书架
          <ChevronRight className='size-3.5' />
        </Link>
      ),
      empty: '开始阅读后，可在这里回到上次的位置',
      content:
        reading.length > 0 &&
        reading.map((book) => {
          const progress = book.readingProgress
          if (!progress) return null
          const percent = Math.round(progress.scrollRatio * 100)
          return (
            <Link
              className={row}
              key={book.id}
              to='/books/$bookId/read/$chapterId'
              params={{ bookId: book.id, chapterId: progress.chapterId }}
            >
              <BookCover
                src={book.cover}
                name={book.name}
                className='w-16 shrink-0 rounded-md p-1.5'
              />
              <div className='min-w-0 flex-1'>
                <div className='truncate font-medium'>{book.name}</div>
                <p className='mt-1 truncate text-xs text-muted-foreground'>
                  {progress.chapterTitle}
                </p>
                <div className='mt-3 flex items-center gap-3'>
                  <div className='h-1 flex-1 overflow-hidden rounded-full bg-muted'>
                    <div className='h-full bg-brand' style={{ width: `${percent}%` }} />
                  </div>
                  <span className='text-xs text-muted-foreground'>本章 {percent}%</span>
                </div>
              </div>
            </Link>
          )
        }),
    },
    rss: {
      link: (
        <Link className={more} to='/rss'>
          {unread > 0 ? `${unread} 篇未读` : '全部文章'}
          <ChevronRight className='size-3.5' />
        </Link>
      ),
      empty: feedCount > 0 ? '没有未读文章，都读完了' : '添加订阅源后，新文章会显示在这里',
      content:
        articles.length > 0 &&
        articles.map((item) => (
          <Link
            key={item.id}
            className={row}
            to='/rss'
            search={{ feed: item.feedId, article: item.id }}
          >
            <span className='flex-1 truncate'>{item.title}</span>
            <span className='max-w-1/3 truncate text-xs text-muted-foreground'>
              {item.feedTitle}
            </span>
          </Link>
        )),
    },
    sites: {
      link: (
        <Link className={more} to='/nav' search={{ home: 'nav' }}>
          个人导航
          <ChevronRight className='size-3.5' />
        </Link>
      ),
      empty: '在个人导航中添加站点即可快速访问',
      content: sites.length > 0 && (
        <div className='grid grid-cols-2 gap-1'>
          {sites.map((site) => (
            <div key={site.id} className='flex min-w-0 items-center'>
              <a
                href={site.url}
                target='_blank'
                rel='noreferrer'
                onClick={() => trackVisit(site.id)}
                className={cn(row, 'flex-1')}
                title={site.title}
              >
                <span className='grid size-8 shrink-0 place-items-center rounded-lg border bg-muted font-medium'>
                  {Array.from(site.title)[0]}
                </span>
                <span className='truncate'>{site.title}</span>
              </a>
              <SitePin link={site} />
            </div>
          ))}
        </div>
      ),
    },
    images: {
      link: (
        <Link className={more} to='/images/history'>
          历史任务
          <ChevronRight className='size-3.5' />
        </Link>
      ),
      empty: '生成的图片会展示在这里',
      content: images.length > 0 && (
        <div className='grid grid-cols-3 gap-3 p-2 sm:grid-cols-5'>
          {images.map((image) => (
            <a key={image.id} href={`/images/${image.id}`} target='_blank' rel='noreferrer'>
              <img
                loading='lazy'
                className='aspect-square w-full rounded-lg object-cover'
                src={`/images/${image.id}`}
                alt={image.prompt}
              />
            </a>
          ))}
        </div>
      ),
    },
  }
  return (
    <>
      <PageHeader
        title='个人工作台'
        actions={
          <Button variant='outline' size='sm' onClick={() => setEditing(true)}>
            <SlidersHorizontal data-icon='inline-start' />
            自定义
          </Button>
        }
      />
      <div className='@container mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-9'>
        <p className='text-sm text-muted-foreground'>
          {new Date(`${today}T12:00`).toLocaleDateString('zh-CN', {
            month: 'long',
            day: 'numeric',
            weekday: 'long',
          })}
        </p>
        <h2 className='mt-2 mb-6 truncate text-2xl font-semibold tracking-tight'>
          {greeting}，{email.split('@')[0]}
        </h2>
        <div className='grid gap-4 @2xl:grid-cols-2'>
          {visible.map((key, index) => {
            const Icon = icons[key]
            const panel = panels[key]
            return (
              <Card
                key={key}
                className={cn(
                  'min-w-0 gap-0 py-4',
                  index === visible.length - 1 && index % 2 === 0 && '@2xl:col-span-2',
                )}
              >
                <CardContent className='px-3'>
                  <div className='mb-3 flex items-center justify-between gap-2 px-2'>
                    <h3 className='flex items-center gap-2 text-sm font-semibold'>
                      <Icon className='size-4 text-muted-foreground' />
                      {sections[key]}
                    </h3>
                    {panel.link}
                  </div>
                  {panel.content || (
                    <p className='flex min-h-24 items-center justify-center p-3 text-center text-sm text-muted-foreground'>
                      {panel.empty}
                    </p>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </div>
      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>自定义工作台</SheetTitle>
            <SheetDescription>
              调整模块顺序和显示内容，至少保留一个。偏好仅保存在当前浏览器。
            </SheetDescription>
          </SheetHeader>
          <LayoutEditor
            layout={layout}
            update={(next) => {
              try {
                saveLayout(ownerId, next)
                setLayout(next)
              } catch {
                toast.add({ type: 'error', title: '浏览器无法保存偏好' })
              }
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  )
}

function LayoutEditor({ layout, update }: { layout: Layout; update: (next: Layout) => void }) {
  const { order, hidden } = layout
  function move(index: number, step: number) {
    const next = [...order]
    const [item] = next.splice(index, 1)
    if (item) next.splice(index + step, 0, item)
    update({ ...layout, order: next })
  }
  return (
    <div className='grid gap-3 overflow-y-auto px-4 pb-6 text-sm'>
      {order.map((key, i) => {
        const visible = !hidden.includes(key)
        return (
          <div className='flex items-center gap-2' key={key}>
            <span className='flex-1'>{sections[key]}</span>
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={`上移${sections[key]}`}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={`下移${sections[key]}`}
              disabled={i === order.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown />
            </Button>
            <Switch
              aria-label={sections[key]}
              checked={visible}
              disabled={visible && hidden.length === order.length - 1}
              onCheckedChange={(checked) =>
                update({
                  ...layout,
                  hidden: checked ? hidden.filter((k) => k !== key) : [...hidden, key],
                })
              }
            />
          </div>
        )
      })}
      <label htmlFor='nav-home' className='mt-2 flex items-center justify-between border-t pt-5'>
        将个人导航设为首页
        <Switch
          id='nav-home'
          checked={layout.navHome}
          onCheckedChange={(navHome) => update({ ...layout, navHome })}
        />
      </label>
    </div>
  )
}
