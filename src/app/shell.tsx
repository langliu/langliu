import { Link, useLocation, useRouter } from '@tanstack/react-router'
import { ArrowRight, Command, LogIn, LogOut, Settings } from 'lucide-react'
import { type CSSProperties, type ReactNode, useState, useSyncExternalStore } from 'react'

import { authClient } from '~/auth/client'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '~/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip'
import { cn } from '~/lib/utils'

import { apps, currentApp, getAppMenu, type AppKey, type SidebarData } from './navigation'
import { FullPageLink, SidebarMenuGroups } from './sidebar-menu'

const DUAL_SIDEBAR_STYLE = {
  '--sidebar-width': '18.5rem',
  '--sidebar-width-icon': '3.25rem',
} as CSSProperties

/** 各应用共用的双栏侧栏外壳：最左侧为纯图标一级应用栏，右侧紧邻当前应用的二级菜单。 */
export function AppShell({
  lockViewport = false,
  children,
  ...data
}: SidebarData & {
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
        <AppSidebar {...data} />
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

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function AppSidebar(data: SidebarData) {
  const { email } = data
  const router = useRouter()
  const { isMobile, setOpen, setOpenMobile } = useSidebar()
  const { pathname, searchStr } = useLocation({
    select: ({ pathname, searchStr }) => ({ pathname, searchStr }),
  })
  // /video 使用原生锚点。服务端收不到 hash，水合后再按浏览器实际地址高亮频道。
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash.slice(1),
    () => '',
  )
  const routeApp = currentApp(pathname)
  const onVideo = routeApp === 'video'
  const [prevRouteApp, setPrevRouteApp] = useState<AppKey>(routeApp)
  const [selectedApp, setSelectedApp] = useState<AppKey>(routeApp)

  // 路由切换（如浏览器前进/后退或站内跳转）时，一级栏同步到当前应用
  if (prevRouteApp !== routeApp) {
    setPrevRouteApp(routeApp)
    setSelectedApp(routeApp)
  }

  const visibleApps = email ? apps : apps.filter((item) => !item.authOnly)
  const menu = getAppMenu(selectedApp, data, { pathname, searchStr, hash })
  const userName = email ? email.split('@')[0] || email : null
  const userInitial = email ? email.trim().charAt(0).toUpperCase() : null

  const closeMobile = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  function selectApp(app: AppKey) {
    setSelectedApp(app)
    if (app === 'dashboard') {
      closeMobile()
      if (onVideo) window.location.assign('/dashboard')
      else void router.navigate({ to: '/dashboard' })
      return
    }
    if (!isMobile) {
      setOpen(true)
    }
  }

  async function signOut() {
    await authClient.signOut()
    await router.navigate({ to: '/login' })
  }

  const activeMeta = apps.find((item) => item.key === selectedApp) ?? apps[0]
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
                            setSelectedApp(routeApp)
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
                  {menu.subtitle}
                </p>
              </div>
            </div>
            <div
              aria-hidden='true'
              className='mt-2 h-px bg-gradient-to-r from-white/[0.08] via-white/[0.04] to-transparent'
            />
          </SidebarHeader>

          <SidebarContent className='px-2 py-1'>
            <SidebarMenuGroups
              menu={menu}
              app={selectedApp}
              current={routeApp}
              closeMobile={closeMobile}
            />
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
                      <Link
                        to='/settings'
                        aria-label='设置'
                        onClick={closeMobile}
                        className='flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground/75 transition-colors hover:bg-white/10 hover:text-foreground'
                      />
                    }
                  >
                    <Settings className='size-3.5' />
                  </TooltipTrigger>
                  <TooltipContent side='top'>设置</TooltipContent>
                </Tooltip>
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
