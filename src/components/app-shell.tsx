import { Link, useLocation, useRouter } from '@tanstack/react-router'
import {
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
} from 'lucide-react'
import { type ComponentProps, type CSSProperties, type ReactNode, useEffect, useState } from 'react'

import { Separator } from '~/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '~/components/ui/sidebar'
import { TooltipProvider } from '~/components/ui/tooltip'
import { planNavItems } from '~/data/plan-nav'
import { authClient } from '~/lib/auth-client'
import type { NavCategory } from '~/lib/nav'
import type { NovelSummary } from '~/lib/novel-utils'
import { cn } from '~/lib/utils'

type AppKey = 'nav' | 'novels' | 'plan'

const APP_ITEMS = [
  { key: 'nav' as const, label: '导航', icon: Compass, authOnly: true },
  { key: 'novels' as const, label: '小说', icon: BookOpen, authOnly: true },
  { key: 'plan' as const, label: '影视导航', icon: Clapperboard, authOnly: false },
] as const

const DUAL_SIDEBAR_STYLE = { '--sidebar-width': '18.5rem' } as CSSProperties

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
  children,
}: {
  /** 未登录访问公开页（如 /plan）时为 null */
  email: string | null
  board?: NavCategory[]
  novels?: NovelSummary[]
  children: ReactNode
}) {
  return (
    <TooltipProvider delay={150}>
      <SidebarProvider style={DUAL_SIDEBAR_STYLE}>
        <AppSidebar email={email} board={board} novels={novels} />
        <SidebarInset className='app-canvas-glow relative overflow-x-clip border border-border/50 md:shadow-2xl'>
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
    <header className='sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border/60 bg-background/75 px-4 backdrop-blur-xl supports-backdrop-filter:bg-background/65 md:px-6'>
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

function AppSidebar({
  email,
  board,
  novels,
}: {
  email: string | null
  board: NavCategory[]
  novels: NovelSummary[]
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

  const onPlan = pathname.startsWith('/plan')
  const routeApp: AppKey = pathname.startsWith('/novels') ? 'novels' : onPlan ? 'plan' : 'nav'
  const [selectedApp, setSelectedApp] = useState<AppKey>(routeApp)

  // 路由切换（如浏览器前进/后退或站内跳转）时，一级栏同步到当前应用
  useEffect(() => {
    setSelectedApp(routeApp)
  }, [routeApp])

  const visibleApps = email ? APP_ITEMS : APP_ITEMS.filter((item) => !item.authOnly)
  const rawCat = new URLSearchParams(searchStr).get('cat')
  const activeCat = rawCat && board.some((cat) => cat.id === rawCat) ? rawCat : null
  const activeHash = hash.replace(/^#/, '')
  const totalLinks = board.reduce((total, cat) => total + countLinks(cat), 0)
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

  // 跨过 /plan 边界时走整页跳转：影视导航带有可选统计脚本，不与个人导航/小说共享页面上下文
  const renderNavLink = (catId?: string) =>
    onPlan ? (
      <FullPageLink
        href={catId ? `/?cat=${encodeURIComponent(catId)}` : '/'}
        onClick={closeMobile}
      />
    ) : (
      <Link to='/' search={catId ? { cat: catId } : {}} onClick={closeMobile} />
    )

  const renderNovelsLink = (novelId?: string) =>
    onPlan ? (
      <FullPageLink href={novelId ? `/novels/${novelId}` : '/novels'} onClick={closeMobile} />
    ) : novelId ? (
      <Link to='/novels/$novelId' params={{ novelId }} onClick={closeMobile} />
    ) : (
      <Link to='/novels' onClick={closeMobile} />
    )

  return (
    <Sidebar variant='inset' collapsible='icon' className='overflow-hidden'>
      <div className='flex size-full flex-row overflow-hidden'>
        {/* 一级菜单：最左侧独立的纯图标栏 */}
        <Sidebar
          collapsible='none'
          className='w-[calc(var(--sidebar-width-icon)+1px)]! shrink-0 border-r border-sidebar-border/80 group-data-[collapsible=icon]:border-r-0'
        >
          <SidebarHeader className='items-center p-2 pt-2.5'>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  size='lg'
                  className='group/brand size-8! justify-center p-0! hover:bg-transparent'
                  tooltip={{ children: 'langliu', hidden: isMobile }}
                  render={
                    email ? (
                      onPlan ? (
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
                      <FullPageLink href='/plan' onClick={closeMobile} />
                    )
                  }
                >
                  <div className='flex aspect-square size-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-indigo-400 text-brand-foreground shadow-md ring-1 shadow-brand/25 ring-white/20 transition-transform duration-200 group-hover/brand:scale-105 group-active/brand:scale-95'>
                    <Command className='size-4' />
                  </div>
                  <span className='sr-only'>langliu</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>

          <SidebarContent>
            <SidebarGroup className='p-2'>
              <SidebarGroupContent>
                <SidebarMenu className='gap-2'>
                  {visibleApps.map((app) => {
                    const active = selectedApp === app.key
                    return (
                      <SidebarMenuItem key={app.key} className='relative flex justify-center'>
                        <span
                          aria-hidden='true'
                          className={cn(
                            'pointer-events-none absolute top-1/2 -left-2 w-0.5 -translate-y-1/2 rounded-r-full bg-brand transition-all duration-200',
                            active
                              ? 'h-5 opacity-100 shadow-[0_0_8px_hsl(var(--brand))]'
                              : 'h-0 opacity-0',
                          )}
                        />
                        <SidebarMenuButton
                          isActive={active}
                          onClick={() => selectApp(app.key)}
                          className={cn(
                            'size-8 justify-center rounded-xl p-0 transition-all duration-200',
                            active
                              ? 'bg-brand/15! text-brand! ring-1 ring-brand/30'
                              : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground',
                          )}
                          tooltip={{ children: app.label, hidden: isMobile }}
                        >
                          <app.icon className='transition-transform duration-200 group-hover/menu-item:scale-105' />
                          <span className='sr-only'>{app.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter className='items-center gap-2 p-2 pb-2.5'>
            <SidebarMenu className='gap-1.5'>
              {userInitial ? (
                <SidebarMenuItem className='flex justify-center'>
                  <div
                    title={email ?? undefined}
                    className='flex size-7 items-center justify-center rounded-full bg-gradient-to-br from-brand/25 to-violet-500/25 text-xs font-semibold text-foreground ring-1 ring-white/15 select-none'
                  >
                    {userInitial}
                  </div>
                </SidebarMenuItem>
              ) : null}
              <SidebarMenuItem className='flex justify-center'>
                {email ? (
                  <SidebarMenuButton
                    onClick={signOut}
                    className='size-8 justify-center rounded-xl p-0 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive'
                    tooltip={{ children: `登出（${email}）`, hidden: isMobile }}
                  >
                    <LogOut />
                    <span className='sr-only'>登出</span>
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton
                    render={<FullPageLink href='/login' />}
                    className='size-8 justify-center rounded-xl p-0 text-muted-foreground transition-colors hover:bg-brand/15 hover:text-brand'
                    tooltip={{ children: '登录', hidden: isMobile }}
                  >
                    <LogIn />
                    <span className='sr-only'>登录</span>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>

        {/* 二级菜单：展示当前选中应用的子菜单 */}
        <Sidebar
          collapsible='none'
          className='w-auto min-w-0 flex-1 group-data-[collapsible=icon]:hidden'
        >
          <SidebarHeader className='h-14 flex-row items-center justify-between border-b border-sidebar-border/80 px-3.5 py-0'>
            <div className='flex min-w-0 items-center gap-2'>
              <activeMeta.icon className='size-3.5 shrink-0 text-brand' />
              <span className='truncate text-sm font-semibold tracking-tight text-foreground'>
                {activeMeta.label}
              </span>
            </div>
            <span className='rounded-full bg-sidebar-accent px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums'>
              {selectedApp === 'nav'
                ? `${totalLinks} 站`
                : selectedApp === 'novels'
                  ? `${novels.length} 本`
                  : `${planNavItems.length} 类`}
            </span>
          </SidebarHeader>

          <SidebarContent>
            <SidebarGroup className='p-2'>
              <SidebarGroupContent>
                <SidebarMenu key={selectedApp} className='animate-slide-right gap-0.5'>
                  {selectedApp === 'nav' ? (
                    <>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          render={renderNavLink()}
                          isActive={pathname === '/' && !activeCat}
                          className='rounded-lg transition-all duration-150 data-active:bg-brand/12 data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-brand/25'
                        >
                          <LayoutGrid className='text-muted-foreground group-data-active/menu-button:text-brand' />
                          <span>全部</span>
                          <SidebarMenuBadge className='rounded-md bg-sidebar-accent/80 px-1.5 text-[11px] tabular-nums'>
                            {totalLinks}
                          </SidebarMenuBadge>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      {board.map((cat) => (
                        <SidebarMenuItem key={cat.id}>
                          <SidebarMenuButton
                            render={renderNavLink(cat.id)}
                            isActive={pathname === '/' && activeCat === cat.id}
                            className='rounded-lg transition-all duration-150 data-active:bg-brand/12 data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-brand/25'
                          >
                            <Folder />
                            <span>{cat.name}</span>
                            <SidebarMenuBadge className='rounded-md bg-sidebar-accent/80 px-1.5 text-[11px] tabular-nums'>
                              {countLinks(cat)}
                            </SidebarMenuBadge>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </>
                  ) : null}

                  {selectedApp === 'novels' ? (
                    <>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          render={renderNovelsLink()}
                          isActive={pathname === '/novels'}
                          className='rounded-lg transition-all duration-150 data-active:bg-brand/12 data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-brand/25'
                        >
                          <Library />
                          <span>全部小说</span>
                          <SidebarMenuBadge className='rounded-md bg-sidebar-accent/80 px-1.5 text-[11px] tabular-nums'>
                            {novels.length}
                          </SidebarMenuBadge>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      {novels.map((novel) => (
                        <SidebarMenuItem key={novel.id}>
                          <SidebarMenuButton
                            render={renderNovelsLink(novel.id)}
                            isActive={
                              pathname === `/novels/${novel.id}` ||
                              pathname.startsWith(`/novels/${novel.id}/`)
                            }
                            className='rounded-lg transition-all duration-150 data-active:bg-brand/12 data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-brand/25'
                          >
                            <BookOpen />
                            <span className='truncate'>{novel.name}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </>
                  ) : null}

                  {selectedApp === 'plan' ? (
                    <>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          render={
                            <FullPageLink href={onPlan ? '#top' : '/plan'} onClick={closeMobile} />
                          }
                          isActive={onPlan && (!activeHash || activeHash === 'top')}
                          className='rounded-lg transition-all duration-150 data-active:bg-brand/12 data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-brand/25'
                        >
                          <MapIcon />
                          <span>全部影视</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      {planNavItems.map((item) => (
                        <SidebarMenuItem key={item.id}>
                          <SidebarMenuButton
                            render={
                              <FullPageLink
                                href={onPlan ? `#${item.id}` : `/plan#${item.id}`}
                                onClick={closeMobile}
                              />
                            }
                            isActive={onPlan && activeHash === item.id}
                            className='rounded-lg transition-all duration-150 data-active:bg-brand/12 data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-brand/25'
                          >
                            <item.icon />
                            <span>{item.title}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </>
                  ) : null}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
      </div>
    </Sidebar>
  )
}
