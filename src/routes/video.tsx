import { createFileRoute } from '@tanstack/react-router'
import { ArrowUp, Hash, Search, Tag, X } from 'lucide-react'
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'

import { AppShell, PageHeader } from '~/components/app-shell'
import { ResourceCard } from '~/components/plan/resource-card'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { plan } from '~/data/plan'
import { planNavItems } from '~/data/plan-nav'
import { analyticsScripts, getAnalyticsConfig } from '~/lib/analytics'
import { getNavBoard } from '~/lib/nav'
import { listNovels } from '~/lib/novels'
import { getSession } from '~/lib/session'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/video')({
  loader: async () => {
    const [analytics, session] = await Promise.all([getAnalyticsConfig(), getSession()])
    if (!session) {
      return { analytics, email: null, board: [], novels: [] }
    }
    const [board, novels] = await Promise.all([getNavBoard(), listNovels()])
    return { analytics, email: session.user.email, board, novels }
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: '影视导航' },
      {
        name: 'description',
        content:
          '影视导航致力于以丰富的内容、优良的观看体验要满足用户在线观看视频的需求，本站提供又新又热的电影、电视剧、动漫、综艺、游戏、娱乐视频在线观看综合影视尽在影视导航。',
      },
    ],
    scripts: loaderData ? analyticsScripts(loaderData.analytics) : [],
  }),
  component: VideoPage,
})

const totalResources = plan.reduce((total, section) => total + section.data.length, 0)
const navIconMap = new Map<string, (typeof planNavItems)[number]['icon']>(
  planNavItems.map((item) => [item.id, item.icon]),
)

function VideoPage() {
  const { analytics, email, board, novels } = Route.useLoaderData()
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [activeSection, setActiveSection] = useState<string>(plan[0]?.id ?? '')
  const [showBackTop, setShowBackTop] = useState(false)

  const normalizedQuery = query.trim().toLowerCase()

  // 支持 `/` 或 `⌘K` 快速聚焦搜索，`Esc` 清空
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target
      const inField =
        target instanceof HTMLElement &&
        Boolean(target.closest('input, textarea, select, [contenteditable]'))

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (!inField && event.key === '/') {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        if (query) {
          setQuery('')
        } else {
          searchRef.current?.blur()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [query])

  // 回到顶部按钮显隐
  useEffect(() => {
    function onScroll() {
      setShowBackTop(window.scrollY > 420)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const filteredSections = useMemo(() => {
    return plan
      .map((section) => {
        const items = section.data.filter((item) => {
          if (activeTag && !item.tags.includes(activeTag)) {
            return false
          }
          if (!normalizedQuery) {
            return true
          }
          return (
            item.title.toLowerCase().includes(normalizedQuery) ||
            item.description.toLowerCase().includes(normalizedQuery) ||
            item.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery)) ||
            section.category.toLowerCase().includes(normalizedQuery)
          )
        })
        return { ...section, data: items }
      })
      .filter((section) => section.data.length > 0)
  }, [normalizedQuery, activeTag])

  // 滚动监听当前可见分类，高亮快捷跳转胶囊
  useEffect(() => {
    const ids = filteredSections.map((section) => section.id)
    if (ids.length === 0) {
      return
    }
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el != null)
    if (elements.length === 0) {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id)
        }
      },
      { rootMargin: '-110px 0px -65% 0px', threshold: 0 },
    )
    for (const el of elements) {
      observer.observe(el)
    }
    return () => observer.disconnect()
  }, [filteredSections])

  const visibleCount = filteredSections.reduce((total, section) => total + section.data.length, 0)
  const isFiltering = Boolean(normalizedQuery || activeTag)

  function toggleTag(tag: string) {
    setActiveTag((current) => (current === tag ? null : tag))
  }

  return (
    <AppShell email={email} board={board} novels={novels}>
      <PageHeader
        title='影视导航'
        description={
          isFiltering
            ? `${visibleCount} / ${totalResources} 个匹配`
            : `${totalResources} 个影视资源`
        }
      />

      <div id='top' className='mx-auto w-full max-w-6xl flex-1 space-y-8 p-4 md:p-6'>
        {analytics.gtmId ? (
          <noscript>
            <iframe
              title='Google Tag Manager'
              src={`https://www.googletagmanager.com/ns.html?id=${analytics.gtmId}`}
              height={0}
              width={0}
              style={{ display: 'none', visibility: 'hidden' }}
            />
          </noscript>
        ) : null}

        {/* 搜索 + 快捷分类跳转胶囊栏 */}
        <div className='space-y-3'>
          <div className='flex flex-wrap items-center gap-2.5'>
            <div className='relative w-full sm:max-w-md'>
              <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                ref={searchRef}
                type='search'
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder='搜索片源站点、标签或简介…'
                aria-label='搜索影视资源'
                className='h-9 rounded-xl border-border/70 bg-card/70 pr-16 pl-9 text-sm shadow-xs backdrop-blur focus-visible:border-brand/60 focus-visible:bg-card'
              />
              {query ? (
                <button
                  type='button'
                  aria-label='清空搜索'
                  onClick={() => setQuery('')}
                  className='absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground'
                >
                  <X className='size-3.5' />
                </button>
              ) : (
                <kbd className='pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 items-center rounded-md border border-border/70 bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-flex'>
                  ⌘K
                </kbd>
              )}
            </div>

            {activeTag ? (
              <button
                type='button'
                onClick={() => setActiveTag(null)}
                className='animate-fade inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/15 px-3 py-1.5 text-xs font-medium text-brand transition-colors hover:bg-brand/25'
              >
                <Tag className='size-3' />
                <span>标签：{activeTag}</span>
                <X className='size-3' />
              </button>
            ) : null}
          </div>

          {/* 分类快捷定位栏 */}
          {filteredSections.length > 1 ? (
            <nav
              aria-label='分类快捷导航'
              className='no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1'
            >
              {filteredSections.map((section) => {
                const Icon = navIconMap.get(section.id)
                const active = activeSection === section.id
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all duration-150',
                      active
                        ? 'border-brand/40 bg-brand/15 text-foreground shadow-xs'
                        : 'border-border/60 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
                    )}
                  >
                    {Icon ? <Icon className={cn('size-3', active && 'text-brand')} /> : null}
                    <span>{section.category}</span>
                    <span className='text-[11px] tabular-nums opacity-65'>
                      {section.data.length}
                    </span>
                  </a>
                )
              })}
            </nav>
          ) : null}
        </div>

        {filteredSections.length === 0 ? (
          <div className='animate-enter flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/70 bg-card/40 py-16 text-center'>
            <div className='flex size-12 items-center justify-center rounded-2xl bg-muted/80 text-muted-foreground'>
              <Search className='size-5' />
            </div>
            <p className='mt-3 text-sm font-medium'>没有找到匹配的影视资源</p>
            <p className='mt-1 text-xs text-muted-foreground'>试试换个关键词或清除标签筛选。</p>
            <Button
              size='sm'
              variant='outline'
              className='mt-4'
              onClick={() => {
                setQuery('')
                setActiveTag(null)
              }}
            >
              重置筛选
            </Button>
          </div>
        ) : (
          <div className='space-y-10'>
            {filteredSections.map((section, sectionIndex) => {
              const Icon = navIconMap.get(section.id)
              return (
                <section
                  key={section.id}
                  id={section.id}
                  style={{ '--stagger': Math.min(sectionIndex, 6) } as CSSProperties}
                  className='animate-enter scroll-mt-20 space-y-4'
                >
                  <div className='flex items-center gap-2.5'>
                    <div className='flex size-6 items-center justify-center rounded-lg bg-brand/12 text-brand ring-1 ring-brand/20'>
                      {Icon ? <Icon className='size-3.5' /> : <Hash className='size-3.5' />}
                    </div>
                    <a href={`#${section.id}`} className='transition-colors hover:text-brand'>
                      <h2 className='text-base font-semibold tracking-tight'>{section.category}</h2>
                    </a>
                    <Badge variant='secondary' className='px-2 text-[11px] tabular-nums'>
                      {section.data.length}
                    </Badge>
                    <div className='h-px flex-1 bg-gradient-to-r from-border/80 to-transparent' />
                  </div>
                  <ul className='grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3'>
                    {section.data.map((item, itemIndex) => (
                      <li key={item.link}>
                        <ResourceCard
                          title={item.title}
                          description={item.description}
                          tags={item.tags}
                          href={item.link}
                          icon={item.icon}
                          index={itemIndex}
                          activeTag={activeTag}
                          onTagClick={toggleTag}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </div>

      {/* 悬浮回到顶部按钮 */}
      <button
        type='button'
        aria-label='回到顶部'
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        className={cn(
          'fixed right-5 bottom-6 z-20 flex size-10 items-center justify-center rounded-full border border-border/80 bg-popover/90 text-foreground shadow-lg backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/50 hover:text-brand',
          showBackTop
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-3 opacity-0',
        )}
      >
        <ArrowUp className='size-4' />
      </button>
    </AppShell>
  )
}
