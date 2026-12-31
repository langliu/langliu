import { Link, useLocation, useRouter } from '@tanstack/react-router'
import { Command, LogIn, LogOut, Settings } from 'lucide-react'
import { type CSSProperties, type ReactNode, useState, useSyncExternalStore } from 'react'

import { authClient } from '~/auth/client'
import { clearSessionCache } from '~/auth/session'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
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
import { TooltipProvider } from '~/components/ui/tooltip'
import { LibrarySidebar } from '~/features/books/components/library-sidebar'
import { cn } from '~/lib/utils'

import { apps, currentApp, getAppMenu, type AppKey, type SidebarData } from './navigation'
import { FullPageLink, SidebarMenuGroups } from './sidebar-menu'
import { writeAppTheme } from './theme'
import { ThemeIcon, themeToggleLabel, useRootTheme } from './theme-toggle'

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
            'app-canvas-glow relative',
            lockViewport ? 'min-h-0 overflow-hidden' : 'overflow-x-clip',
          )}
        >
          {children}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

// 外层折叠只隐藏二级菜单，一级按钮不跟随 SidebarMenuButton 的折叠尺寸。
const railButton =
  'size-9! justify-center rounded-[10px]! p-0! group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0!'

function AccountAvatar({ initial }: { initial: string | null }) {
  return (
    <div className='flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-br from-brand/30 to-violet-500/30 text-xs font-semibold text-foreground ring-1 ring-foreground/15 select-none'>
      {initial}
    </div>
  )
}

/**
 * 账号菜单：固定在最左侧一级图标栏底部，始终只显示头像；点击向上展开
 * 「头像 + 用户名 + 邮箱」、主题切换 / 设置 / 退出登录。
 */
function AccountMenu({
  email,
  userName,
  userInitial,
  showTooltip,
  onSelect,
}: {
  email: string
  userName: string
  userInitial: string
  showTooltip: boolean
  onSelect: () => void
}) {
  const router = useRouter()
  const theme = useRootTheme()
  const themeLabel = themeToggleLabel(theme)

  async function signOut() {
    await authClient.signOut()
    clearSessionCache()
    await router.navigate({ to: '/login' })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            tooltip={{ children: userName, hidden: !showTooltip }}
            className={cn(
              railButton,
              'hover:bg-foreground/[0.06] data-popup-open:bg-foreground/10',
            )}
          />
        }
      >
        <AccountAvatar initial={userInitial} />
        <span className='sr-only'>{userName}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side='top' align='start' sideOffset={4} className='min-w-56 rounded-lg'>
        <DropdownMenuGroup>
          <DropdownMenuLabel className='p-0 font-normal'>
            <div className='flex items-center gap-2 px-1 py-1.5 text-left text-sm'>
              <AccountAvatar initial={userInitial} />
              <div className='grid flex-1 text-left text-sm leading-tight'>
                <span className='truncate font-medium'>{userName}</span>
                <span className='truncate text-xs text-muted-foreground'>{email}</span>
              </div>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => writeAppTheme(theme === 'dark' ? 'light' : 'dark')}>
            <ThemeIcon />
            {themeLabel}
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link to='/settings' />} onClick={onSelect}>
            <Settings />
            设置
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant='destructive' onClick={signOut}>
          <LogOut />
          退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
  const menu =
    selectedApp === 'books' ? null : getAppMenu(selectedApp, data, { pathname, searchStr, hash })
  const userName = email ? email.split('@')[0] || email : null
  const userInitial = email ? email.trim().charAt(0).toUpperCase() : null

  const closeMobile = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  function selectApp(app: AppKey) {
    if (app === 'books' && routeApp !== 'books') {
      closeMobile()
      if (!isMobile) setOpen(true)
      if (onVideo) window.location.assign('/books')
      else void router.navigate({ to: '/books' })
      return
    }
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

  const activeMeta = apps.find((item) => item.key === selectedApp) ?? apps[0]
  return (
    <Sidebar collapsible='icon' className='overflow-hidden group-data-[side=left]:border-r-0'>
      <div className='flex size-full flex-row overflow-hidden'>
        {/* 一级菜单：最左侧独立的纯图标应用切换栏 */}
        <Sidebar
          collapsible='none'
          className='w-(--sidebar-width-icon)! shrink-0 border-r border-black/[0.06] bg-black/[0.04] dark:border-white/[0.06] dark:bg-black/20'
        >
          <SidebarHeader className='items-center px-0 pt-2.5 pb-2'>
            <SidebarMenu className='items-center'>
              <SidebarMenuItem className='flex justify-center'>
                <SidebarMenuButton
                  size='lg'
                  className={cn(railButton, 'group/brand hover:bg-transparent')}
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
            <div aria-hidden='true' className='mt-2 h-px w-5 bg-foreground/[0.08]' />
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
                            railButton,
                            'relative transition-all duration-200',
                            active
                              ? 'bg-brand/16! text-brand! shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ring-1 ring-brand/35'
                              : 'text-muted-foreground/75 hover:bg-foreground/[0.06] hover:text-foreground',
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

          {/* 一级栏底部：账号头像（始终只显示头像，点击展开账号菜单）/ 登录按钮 */}
          <SidebarFooter className='px-0 pb-2.5'>
            <SidebarMenu className='items-center'>
              <SidebarMenuItem className='flex justify-center'>
                {email ? (
                  <AccountMenu
                    email={email}
                    userName={userName ?? email}
                    userInitial={userInitial ?? ''}
                    showTooltip={!isMobile}
                    onSelect={closeMobile}
                  />
                ) : (
                  <SidebarMenuButton
                    render={<FullPageLink href='/login' />}
                    className={cn(
                      railButton,
                      'text-muted-foreground hover:bg-brand/15 hover:text-brand',
                    )}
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

        {/* 二级菜单：展示当前选中应用的子菜单 */}
        <Sidebar
          collapsible='none'
          className='w-auto min-w-0 flex-1 border-r group-data-[collapsible=icon]:hidden'
        >
          {menu ? (
            <>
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
                  className='mt-2 h-px bg-gradient-to-r from-foreground/[0.08] via-foreground/[0.04] to-transparent'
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
            </>
          ) : (
            <LibrarySidebar closeMobile={closeMobile} />
          )}
        </Sidebar>
      </div>
    </Sidebar>
  )
}
