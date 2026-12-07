import { Link, useLocation, useRouter } from '@tanstack/react-router'
import {
  ArrowRight,
  BookOpen,
  Clapperboard,
  Command,
  Compass,
  Folder,
  LayoutGrid,
  Library,
  LogIn,
  LogOut,
  MapIcon,
  PanelsTopLeft,
  Rss,
} from 'lucide-react'
import { type ComponentProps, type CSSProperties, type ReactNode, useEffect, useState } from 'react'

import { Separator } from '~/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '~/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip'
import { plan } from '~/data/plan'
import { planNavItems } from '~/data/plan-nav'
import { authClient } from '~/lib/auth-client'
import type { NavCategory } from '~/lib/nav'
import type { NovelStatus, NovelSummary } from '~/lib/novel-utils'
import { cn } from '~/lib/utils'

type AppKey = 'nav' | 'novels' | 'plan' | 'rss' | 'video'

type PlanProjectLink = { id: string; name: string; taskCount?: number }

type RssFeedLink = { id: string; title: string; articleCount: number }

const APP_ITEMS = [
  { key: 'nav' as const, label: '个人导航', shortLabel: '导航', icon: Compass, authOnly: true },
  { key: 'novels' as const, label: '小说书架', shortLabel: '小说', icon: BookOpen, authOnly: true },
  {
    key: 'plan' as const,
    label: '项目管理',
    shortLabel: '项目',
    icon: PanelsTopLeft,
    authOnly: true,
  },
  { key: 'rss' as const, label: 'RSS 订阅', shortLabel: 'RSS', icon: Rss, authOnly: true },
  {
    key: 'video' as const,
    label: '影视导航',
    shortLabel: '影视',
    icon: Clapperboard,
    authOnly: false,
  },
] as const

const DUAL_SIDEBAR_STYLE = {
  '--sidebar-width': '18.5rem',
  '--sidebar-width-icon': '3.25rem',
} as CSSProperties

const NOVEL_STATUS_DOT: Record<NovelStatus, string> = {
  serializing: 'bg-brand',
  completed: 'bg-emerald-400',
  paused: 'bg-amber-400',
}

const planSectionCounts = new Map<string, number>(
  plan.map((section) => [section.id, section.data.length]),
)
const totalPlanResources = plan.reduce((total, section) => total + section.data.length, 0)

function countLinks(cat: NavCategory) {
  return cat.subcategories.reduce((total, sub) => total + sub.links.length, 0)
}

/** 用于 Base UI `render` 属性的原生整页链接，children 由外层 SidebarMenuButton 注入。 */
function FullPageLink({ children, ...props }: ComponentProps<'a'>) {
  return <a {...props}>{children}</a>
}

/** 各应用共用的双栏侧栏外壳：最左侧为纯图标一级应用栏，右侧紧邻当前应用的二级菜单。 */
export function AppShell({
  email,
  board = [],
  novels = [],
  projects = [],
  rss,
  lockViewport = false,
  children,
}: {
  /** 未登录访问公开页（如 /video）时为 null */
  email: string | null
  board?: NavCategory[]
  novels?: NovelSummary[]
  projects?: PlanProjectLink[]
  rss?: { feeds: RssFeedLink[]; articles: number }
  /** 锁定外层视口高度，仅让页面内部主区域滚动（用于分栏阅读等工作台） */
  lockViewport?: boolean
  children: ReactNode
}) {
  return (
    <TooltipProvider delay={150}>
      <SidebarProvider
        style={DUAL_SIDEBAR_STYLE}
        className={cn(lockViewport && 'h-dvh max-h-dvh overflow-hidden')}
      >
        <AppSidebar email={email} board={board} novels={novels} projects={projects} rss={rss} />
        <SidebarInset
          className={cn(
            'app-canvas-glow relative border border-border/50 md:shadow-2xl',
            lockViewport ? 'min-h-0 overflow-hidden' : 'overflow-x-clip',
          )}
        >
          {children}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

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

const navButtonClass =
  'h-9 rounded-[9px] px-2.5 gap-2.5 text-[13px] text-sidebar-foreground/75 transition-all duration-150 hover:bg-white/[0.05] hover:text-foreground data-active:bg-white/[0.08]! data-active:font-medium data-active:text-foreground! data-active:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] data-active:ring-1 data-active:ring-white/[0.09] [&>svg]:size-4 [&>svg]:text-muted-foreground/75 hover:[&>svg]:text-foreground/90 data-active:[&>svg]:text-brand!'

function CountPill({ count, active }: { count: number; active: boolean }) {
  return (
    <span
      className={cn(
        'ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1.5 text-[11px] font-medium tabular-nums transition-colors',
        active
          ? 'bg-brand/18 text-brand'
          : 'bg-white/[0.04] text-muted-foreground/70 group-hover/menu-button:bg-white/[0.07] group-hover/menu-button:text-muted-foreground',
      )}
    >
      {count}
    </span>
  )
}

function AppSidebar({
  email,
  board,
  novels,
  projects,
  rss,
}: {
  email: string | null
  board: NavCategory[]
  novels: NovelSummary[]
  projects: PlanProjectLink[]
  rss?: { feeds: RssFeedLink[]; articles: number }
}) {
  const router = useRouter()
  const { isMobile, setOpen, setOpenMobile } = useSidebar()
  const { pathname, searchStr, hash } = useLocation({
    select: (location) => ({
      pathname: location.pathname,
      searchStr: location.searchStr,
      hash: location.hash,
    }),
  })

  const onVideo = pathname === '/video'
  const onPlan = pathname === '/plan'
  const onRss = pathname.startsWith('/rss')
  const routeApp: AppKey = pathname.startsWith('/novels')
    ? 'novels'
    : onVideo
      ? 'video'
      : onPlan
        ? 'plan'
        : onRss
          ? 'rss'
          : 'nav'
  const normalizedHash = hash.replace(/^#/, '')
  const [prevRouteApp, setPrevRouteApp] = useState<AppKey>(routeApp)
  const [selectedApp, setSelectedApp] = useState<AppKey>(routeApp)
  const [prevHash, setPrevHash] = useState(normalizedHash)
  const [liveHash, setLiveHash] = useState(normalizedHash)

  // 路由切换（如浏览器前进/后退或站内跳转）时，一级栏同步到当前应用
  if (prevRouteApp !== routeApp) {
    setPrevRouteApp(routeApp)
    setSelectedApp(routeApp)
  }

  if (prevHash !== normalizedHash) {
    setPrevHash(normalizedHash)
    setLiveHash(normalizedHash)
  }

  // 监听页内锚点变化（/video 分类跳转走原生 <a> 锚点，需要监听 hashchange 实时同步高亮）
  useEffect(() => {
    function onHashChange() {
      setLiveHash(window.location.hash.replace(/^#/, ''))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const visibleApps = email ? APP_ITEMS : APP_ITEMS.filter((item) => !item.authOnly)
  const search = new URLSearchParams(searchStr)
  const rawCat = search.get('cat')
  const rawProject = search.get('project')
  const rawFeed = search.get('feed')
  const activeProject = projects.some(({ id }) => id === rawProject) ? rawProject : null
  const activeFeed = rss?.feeds.some(({ id }) => id === rawFeed) ? rawFeed : null
  const activeCat = rawCat && board.some((cat) => cat.id === rawCat) ? rawCat : null
  const totalLinks = board.reduce((total, cat) => total + countLinks(cat), 0)
  const hasProjectCounts = projects.some((project) => project.taskCount !== undefined)
  const totalPlanTasks = projects.reduce((total, project) => total + (project.taskCount ?? 0), 0)
  const userName = email ? email.split('@')[0] || email : null
  const userInitial = email ? email.trim().charAt(0).toUpperCase() : null

  const closeMobile = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  function selectApp(app: AppKey) {
    setSelectedApp(app)
    if (!isMobile) {
      setOpen(true)
    }
  }

  async function signOut() {
    await authClient.signOut()
    await router.navigate({ to: '/login' })
  }

  const activeMeta = APP_ITEMS.find((item) => item.key === selectedApp) ?? APP_ITEMS[0]
  const headerSubtitle =
    selectedApp === 'nav'
      ? `${board.length} 个分类 · ${totalLinks} 个站点`
      : selectedApp === 'novels'
        ? `${novels.length} 本收藏`
        : selectedApp === 'plan'
          ? onPlan
            ? hasProjectCounts
              ? `${projects.length} 个项目 · ${totalPlanTasks} 项任务`
              : `${projects.length} 个项目`
            : '个人工作台'
          : selectedApp === 'rss'
            ? rss
              ? `${rss.feeds.length} 个订阅源 · ${rss.articles} 篇文章`
              : '聚合外站更新'
            : `${planNavItems.length} 个频道 · ${totalPlanResources} 项资源`

  // 影视导航单独加载可选统计脚本，跨过 /video 边界时走整页跳转。
  const renderPlanLink = (project?: string) =>
    onVideo ? (
      <FullPageLink href='/plan' onClick={closeMobile} />
    ) : (
      <Link to='/plan' search={project ? { project } : {}} onClick={closeMobile} />
    )

  const renderNavLink = (catId?: string) =>
    onVideo ? (
      <FullPageLink
        href={catId ? `/?cat=${encodeURIComponent(catId)}` : '/'}
        onClick={closeMobile}
      />
    ) : (
      <Link to='/' search={catId ? { cat: catId } : {}} onClick={closeMobile} />
    )

  const renderNovelsLink = (novelId?: string) =>
    onVideo ? (
      <FullPageLink href={novelId ? `/novels/${novelId}` : '/novels'} onClick={closeMobile} />
    ) : novelId ? (
      <Link to='/novels/$novelId' params={{ novelId }} onClick={closeMobile} />
    ) : (
      <Link to='/novels' onClick={closeMobile} />
    )

  const renderRssLink = (feed?: string) =>
    onVideo ? (
      <FullPageLink
        href={feed ? `/rss?feed=${encodeURIComponent(feed)}` : '/rss'}
        onClick={closeMobile}
      />
    ) : (
      <Link to='/rss' search={feed ? { feed } : {}} onClick={closeMobile} />
    )

  return (
    <Sidebar variant='inset' collapsible='icon' className='overflow-hidden'>
      <div className='flex size-full flex-row overflow-hidden'>
        {/* 一级菜单：最左侧独立的纯图标应用切换栏 */}
        <Sidebar
          collapsible='none'
          className='w-(--sidebar-width-icon)! shrink-0 border-r border-white/[0.06] bg-black/20 group-data-[collapsible=icon]:border-r-0 group-data-[collapsible=icon]:bg-transparent'
        >
          <SidebarHeader className='items-center px-0 pt-2.5 pb-2'>
            <SidebarMenu className='items-center'>
              <SidebarMenuItem className='flex justify-center'>
                <SidebarMenuButton
                  size='lg'
                  className='group/brand size-9! justify-center rounded-[10px]! p-0! hover:bg-transparent'
                  tooltip={{ children: 'langliu', hidden: isMobile }}
                  render={
                    email ? (
                      onVideo ? (
                        <FullPageLink href='/' onClick={closeMobile} />
                      ) : (
                        <Link
                          to='/'
                          search={{}}
                          onClick={() => {
                            setSelectedApp('nav')
                            closeMobile()
                          }}
                        />
                      )
                    ) : (
                      <FullPageLink href='/video' onClick={closeMobile} />
                    )
                  }
                >
                  <div className='flex size-9 items-center justify-center rounded-[10px] bg-gradient-to-br from-brand via-indigo-500 to-violet-500 text-brand-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_-6px_hsl(var(--brand)/0.7)] ring-white/20 transition-transform duration-200 group-hover/brand:scale-[1.04] group-active/brand:scale-95'>
                    <Command className='size-[17px]' />
                  </div>
                  <span className='sr-only'>langliu</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <div aria-hidden='true' className='mt-2 h-px w-5 bg-white/[0.08]' />
          </SidebarHeader>

          <SidebarContent>
            <SidebarGroup className='px-0 py-1.5'>
              <SidebarGroupContent>
                <SidebarMenu className='items-center gap-2'>
                  {visibleApps.map((app) => {
                    const active = selectedApp === app.key
                    const isCurrentRoute = routeApp === app.key
                    return (
                      <SidebarMenuItem
                        key={app.key}
                        className='relative flex w-full justify-center'
                      >
                        <span
                          aria-hidden='true'
                          className={cn(
                            'pointer-events-none absolute top-1/2 left-0.5 w-[3px] -translate-y-1/2 rounded-full bg-brand transition-all duration-200',
                            active
                              ? 'h-4 opacity-100 shadow-[0_0_8px_hsl(var(--brand)/0.85)]'
                              : 'h-0 opacity-0',
                          )}
                        />
                        <SidebarMenuButton
                          isActive={active}
                          onClick={() => selectApp(app.key)}
                          className={cn(
                            'relative size-9! justify-center rounded-[10px]! p-0! transition-all duration-200',
                            active
                              ? 'bg-brand/16! text-brand! shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ring-1 ring-brand/35'
                              : 'text-muted-foreground/75 hover:bg-white/[0.06] hover:text-foreground',
                          )}
                          tooltip={{ children: app.label, hidden: isMobile }}
                        >
                          <app.icon className='size-[17px] transition-transform duration-200 group-hover/menu-item:scale-105' />
                          {/* 当预览其他应用菜单时，在当前所在应用图标右上角留一个微弱指示点 */}
                          {isCurrentRoute && !active ? (
                            <span
                              aria-hidden='true'
                              className='absolute top-1.5 right-1.5 size-1.5 rounded-full bg-brand/80'
                            />
                          ) : null}
                          <span className='sr-only'>{app.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          {/* 仅在侧栏折叠为纯图标态时，在一级栏底部显示头像与登出/登录按钮 */}
          <SidebarFooter className='hidden items-center gap-2 px-0 pb-2.5 group-data-[collapsible=icon]:flex'>
            <SidebarMenu className='items-center gap-1.5'>
              {userInitial ? (
                <SidebarMenuItem className='flex justify-center'>
                  <div
                    title={email ?? undefined}
                    className='flex size-8 items-center justify-center rounded-[9px] bg-gradient-to-br from-brand/25 to-violet-500/25 text-xs font-semibold text-foreground ring-1 ring-white/15 select-none'
                  >
                    {userInitial}
                  </div>
                </SidebarMenuItem>
              ) : null}
              <SidebarMenuItem className='flex justify-center'>
                {email ? (
                  <SidebarMenuButton
                    onClick={signOut}
                    className='size-8! justify-center rounded-[9px]! p-0! text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive'
                    tooltip={{ children: `登出（${email}）`, hidden: isMobile }}
                  >
                    <LogOut className='size-4' />
                    <span className='sr-only'>登出</span>
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton
                    render={<FullPageLink href='/login' />}
                    className='size-8! justify-center rounded-[9px]! p-0! text-muted-foreground transition-colors hover:bg-brand/15 hover:text-brand'
                    tooltip={{ children: '登录', hidden: isMobile }}
                  >
                    <LogIn className='size-4' />
                    <span className='sr-only'>登录</span>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>

        {/* 二级菜单：展示当前选中应用的子菜单与底部账号卡片 */}
        <Sidebar
          collapsible='none'
          className='w-auto min-w-0 flex-1 group-data-[collapsible=icon]:hidden'
        >
          <SidebarHeader className='px-3 pt-2.5 pb-2'>
            <div className='flex items-center gap-2.5 px-0.5 py-0.5'>
              <div className='flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand/12 text-brand ring-1 ring-brand/20'>
                <activeMeta.icon className='size-3.5' />
              </div>
              <div className='min-w-0 flex-1'>
                <p className='truncate text-[13px] leading-tight font-semibold tracking-tight text-foreground'>
                  {activeMeta.label}
                </p>
                <p className='mt-0.5 truncate text-[11px] leading-tight text-muted-foreground/75 tabular-nums'>
                  {headerSubtitle}
                </p>
              </div>
            </div>
            <div
              aria-hidden='true'
              className='mt-2 h-px bg-gradient-to-r from-white/[0.08] via-white/[0.04] to-transparent'
            />
          </SidebarHeader>

          <SidebarContent className='px-2 py-1'>
            <div key={selectedApp} className='animate-slide-right space-y-3'>
              {selectedApp === 'nav' ? (
                <>
                  <SidebarGroup className='p-0'>
                    <SidebarGroupContent>
                      <SidebarMenu className='gap-0.5'>
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            render={renderNavLink()}
                            isActive={pathname === '/' && !activeCat}
                            className={navButtonClass}
                          >
                            <LayoutGrid />
                            <span className='truncate'>全部站点</span>
                            <CountPill count={totalLinks} active={pathname === '/' && !activeCat} />
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>

                  {board.length > 0 ? (
                    <SidebarGroup className='p-0'>
                      <SidebarGroupLabel className='h-6 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground/55'>
                        分类目录
                      </SidebarGroupLabel>
                      <SidebarGroupContent>
                        <SidebarMenu className='gap-0.5'>
                          {board.map((cat) => {
                            const isActive = pathname === '/' && activeCat === cat.id
                            return (
                              <SidebarMenuItem key={cat.id}>
                                <SidebarMenuButton
                                  render={renderNavLink(cat.id)}
                                  isActive={isActive}
                                  className={navButtonClass}
                                >
                                  <Folder />
                                  <span className='truncate'>{cat.name}</span>
                                  <CountPill count={countLinks(cat)} active={isActive} />
                                </SidebarMenuButton>
                              </SidebarMenuItem>
                            )
                          })}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </SidebarGroup>
                  ) : null}
                </>
              ) : null}

              {selectedApp === 'novels' ? (
                <>
                  <SidebarGroup className='p-0'>
                    <SidebarGroupContent>
                      <SidebarMenu className='gap-0.5'>
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            render={renderNovelsLink()}
                            isActive={pathname === '/novels'}
                            className={navButtonClass}
                          >
                            <Library />
                            <span className='truncate'>全部小说</span>
                            <CountPill count={novels.length} active={pathname === '/novels'} />
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>

                  {novels.length > 0 ? (
                    <SidebarGroup className='p-0'>
                      <SidebarGroupLabel className='h-6 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground/55'>
                        我的书架
                      </SidebarGroupLabel>
                      <SidebarGroupContent>
                        <SidebarMenu className='gap-0.5'>
                          {novels.map((novel) => {
                            const isActive =
                              pathname === `/novels/${novel.id}` ||
                              pathname.startsWith(`/novels/${novel.id}/`)
                            return (
                              <SidebarMenuItem key={novel.id}>
                                <SidebarMenuButton
                                  render={renderNovelsLink(novel.id)}
                                  isActive={isActive}
                                  className={navButtonClass}
                                >
                                  <span
                                    aria-hidden='true'
                                    className={cn(
                                      'size-1.5 shrink-0 rounded-full',
                                      NOVEL_STATUS_DOT[novel.status],
                                    )}
                                  />
                                  <span className='min-w-0 flex-1 truncate'>{novel.name}</span>
                                  <CountPill count={novel.chapterCount} active={isActive} />
                                </SidebarMenuButton>
                              </SidebarMenuItem>
                            )
                          })}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </SidebarGroup>
                  ) : null}
                </>
              ) : null}

              {selectedApp === 'plan' ? (
                <>
                  <SidebarGroup className='p-0'>
                    <SidebarGroupContent>
                      <SidebarMenu className='gap-0.5'>
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            render={renderPlanLink()}
                            isActive={onPlan && !activeProject}
                            className={navButtonClass}
                          >
                            <LayoutGrid />
                            <span className='truncate'>全部任务</span>
                            {hasProjectCounts ? (
                              <CountPill count={totalPlanTasks} active={onPlan && !activeProject} />
                            ) : null}
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>

                  {projects.length > 0 ? (
                    <SidebarGroup className='p-0'>
                      <SidebarGroupLabel className='h-6 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground/55'>
                        我的项目
                      </SidebarGroupLabel>
                      <SidebarGroupContent>
                        <SidebarMenu className='gap-0.5'>
                          {projects.map((project) => {
                            const isActive = onPlan && activeProject === project.id
                            return (
                              <SidebarMenuItem key={project.id}>
                                <SidebarMenuButton
                                  render={renderPlanLink(project.id)}
                                  isActive={isActive}
                                  className={navButtonClass}
                                  title={project.name}
                                >
                                  <Folder />
                                  <span className='truncate'>{project.name}</span>
                                  {project.taskCount !== undefined ? (
                                    <CountPill count={project.taskCount} active={isActive} />
                                  ) : null}
                                </SidebarMenuButton>
                              </SidebarMenuItem>
                            )
                          })}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </SidebarGroup>
                  ) : null}
                </>
              ) : null}

              {selectedApp === 'rss' ? (
                <>
                  <SidebarGroup className='p-0'>
                    <SidebarGroupContent>
                      <SidebarMenu className='gap-0.5'>
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            render={renderRssLink()}
                            isActive={onRss && !activeFeed}
                            className={navButtonClass}
                          >
                            <Rss />
                            <span className='truncate'>全部文章</span>
                            {rss ? (
                              <CountPill count={rss.articles} active={onRss && !activeFeed} />
                            ) : null}
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>

                  {rss && rss.feeds.length > 0 ? (
                    <SidebarGroup className='p-0'>
                      <SidebarGroupLabel className='h-6 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground/55'>
                        我的订阅源
                      </SidebarGroupLabel>
                      <SidebarGroupContent>
                        <SidebarMenu className='gap-0.5'>
                          {rss.feeds.map((feed) => {
                            const isActive = onRss && activeFeed === feed.id
                            return (
                              <SidebarMenuItem key={feed.id}>
                                <SidebarMenuButton
                                  render={renderRssLink(feed.id)}
                                  isActive={isActive}
                                  className={navButtonClass}
                                  title={feed.title}
                                >
                                  <span
                                    aria-hidden='true'
                                    className={cn(
                                      'ml-1 size-1.5 shrink-0 rounded-full transition-colors',
                                      isActive ? 'bg-brand' : 'bg-muted-foreground/40',
                                    )}
                                  />
                                  <span className='truncate'>{feed.title}</span>
                                  <CountPill count={feed.articleCount} active={isActive} />
                                </SidebarMenuButton>
                              </SidebarMenuItem>
                            )
                          })}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </SidebarGroup>
                  ) : null}
                </>
              ) : null}

              {selectedApp === 'video' ? (
                <>
                  <SidebarGroup className='p-0'>
                    <SidebarGroupContent>
                      <SidebarMenu className='gap-0.5'>
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            render={
                              <FullPageLink
                                href={onVideo ? '#top' : '/video'}
                                onClick={() => {
                                  if (onVideo) {
                                    setLiveHash('top')
                                  }
                                  closeMobile()
                                }}
                              />
                            }
                            isActive={onVideo && (!liveHash || liveHash === 'top')}
                            className={navButtonClass}
                          >
                            <MapIcon />
                            <span className='truncate'>全部影视</span>
                            <CountPill
                              count={totalPlanResources}
                              active={onVideo && (!liveHash || liveHash === 'top')}
                            />
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>

                  <SidebarGroup className='p-0'>
                    <SidebarGroupLabel className='h-6 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground/55'>
                      资源频道
                    </SidebarGroupLabel>
                    <SidebarGroupContent>
                      <SidebarMenu className='gap-0.5'>
                        {planNavItems.map((item) => {
                          const isActive = onVideo && liveHash === item.id
                          const count = planSectionCounts.get(item.id) ?? 0
                          return (
                            <SidebarMenuItem key={item.id}>
                              <SidebarMenuButton
                                render={
                                  <FullPageLink
                                    href={onVideo ? `#${item.id}` : `/video#${item.id}`}
                                    onClick={() => {
                                      if (onVideo) {
                                        setLiveHash(item.id)
                                      }
                                      closeMobile()
                                    }}
                                  />
                                }
                                isActive={isActive}
                                className={navButtonClass}
                              >
                                <item.icon />
                                <span className='truncate'>{item.title}</span>
                                <CountPill count={count} active={isActive} />
                              </SidebarMenuButton>
                            </SidebarMenuItem>
                          )
                        })}
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>
                </>
              ) : null}
            </div>
          </SidebarContent>

          {/* 底部账号卡片 / 登录入口 */}
          <SidebarFooter className='p-2.5 pt-2'>
            <div
              aria-hidden='true'
              className='mb-2 h-px bg-gradient-to-r from-white/[0.08] via-white/[0.04] to-transparent'
            />
            {email ? (
              <div className='flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2 transition-colors hover:border-white/[0.11] hover:bg-white/[0.04]'>
                <div className='flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-br from-brand/30 to-violet-500/30 text-xs font-semibold text-foreground ring-1 ring-white/15 select-none'>
                  {userInitial}
                </div>
                <div className='min-w-0 flex-1'>
                  <p className='truncate text-xs leading-tight font-medium text-foreground'>
                    {userName}
                  </p>
                  <p className='mt-0.5 truncate text-[11px] leading-tight text-muted-foreground/70'>
                    {email}
                  </p>
                </div>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type='button'
                        aria-label='退出登录'
                        onClick={signOut}
                        className='flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground/75 transition-colors hover:bg-destructive/15 hover:text-destructive'
                      />
                    }
                  >
                    <LogOut className='size-3.5' />
                  </TooltipTrigger>
                  <TooltipContent side='top'>退出登录</TooltipContent>
                </Tooltip>
              </div>
            ) : (
              <a
                href='/login'
                onClick={closeMobile}
                className='group flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 transition-all hover:border-brand/40 hover:bg-brand/10'
              >
                <div className='flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand'>
                  <LogIn className='size-3.5' />
                </div>
                <div className='min-w-0 flex-1'>
                  <p className='text-xs font-medium text-foreground'>登录工作台</p>
                  <p className='text-[11px] text-muted-foreground/75'>管理导航、小说与项目</p>
                </div>
                <ArrowRight className='size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand' />
              </a>
            )}
          </SidebarFooter>
        </Sidebar>
      </div>
    </Sidebar>
  )
}
