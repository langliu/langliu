import { Link } from '@tanstack/react-router'
import type { ComponentProps } from 'react'

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '~/components/ui/sidebar'
import { cn } from '~/lib/utils'

import { apps, type AppKey, type AppMenu } from './navigation'

/** 用于 Base UI `render` 属性的原生整页链接，children 由外层 SidebarMenuButton 注入。 */
export function FullPageLink({ children, ...props }: ComponentProps<'a'>) {
  return <a {...props}>{children}</a>
}

const navButtonClass =
  'h-9 rounded-[9px] px-2.5 gap-2.5 text-[13px] text-sidebar-foreground/75 transition-all duration-150 hover:bg-foreground/[0.05] hover:text-foreground data-active:bg-foreground/[0.08]! data-active:font-medium data-active:text-foreground! data-active:shadow-[inset_0_1px_0_hsl(var(--foreground)/0.08)] data-active:ring-1 data-active:ring-foreground/[0.09] [&>svg]:size-4 [&>svg]:text-muted-foreground/75 hover:[&>svg]:text-foreground/90 data-active:[&>svg]:text-brand!'

function CountPill({ count, active }: { count: number; active: boolean }) {
  return (
    <span
      className={cn(
        'ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1.5 text-[11px] font-medium tabular-nums transition-colors',
        active
          ? 'bg-brand/18 text-brand'
          : 'bg-foreground/[0.04] text-muted-foreground/70 group-hover/menu-button:bg-foreground/[0.07] group-hover/menu-button:text-muted-foreground',
      )}
    >
      {count}
    </span>
  )
}

export function SidebarMenuGroups({
  menu,
  app,
  current,
  closeMobile,
}: {
  menu: AppMenu
  app: AppKey
  current: AppKey
  closeMobile: () => void
}) {
  // /video 的统计脚本随页面加载，进出该页必须使用整页跳转。
  const onVideo = current === 'video'
  function renderLink(id?: string, target = app): React.ReactElement {
    switch (target) {
      case 'dashboard': {
        const shortcut = apps.find((item) => item.key === id)
        if (shortcut) return renderLink(undefined, shortcut.key)
        return onVideo ? (
          <FullPageLink href='/dashboard' onClick={closeMobile} />
        ) : (
          <Link to='/dashboard' onClick={closeMobile} />
        )
      }
      case 'video':
        return (
          <FullPageLink
            href={onVideo ? `#${id ?? 'top'}` : id ? `/video#${id}` : '/video'}
            onClick={closeMobile}
          />
        )
      case 'settings':
        return onVideo ? (
          <FullPageLink href='/settings' onClick={closeMobile} />
        ) : (
          <Link to='/settings' onClick={closeMobile} />
        )
      case 'nav':
        return onVideo ? (
          <FullPageLink
            href={id ? `/nav?cat=${encodeURIComponent(id)}` : '/nav?home=nav'}
            onClick={closeMobile}
          />
        ) : (
          <Link to='/nav' search={id ? { cat: id } : { home: 'nav' }} onClick={closeMobile} />
        )
      case 'plan':
        return onVideo ? (
          <FullPageLink href='/plan' onClick={closeMobile} />
        ) : (
          <Link to='/plan' search={id ? { project: id } : {}} onClick={closeMobile} />
        )
      case 'rss':
        return onVideo ? (
          <FullPageLink
            href={id ? `/rss?feed=${encodeURIComponent(id)}` : '/rss'}
            onClick={closeMobile}
          />
        ) : (
          <Link to='/rss' search={id ? { feed: id } : {}} onClick={closeMobile} />
        )
      case 'image':
        return onVideo ? (
          <FullPageLink href={id ? '/images/history' : '/images'} onClick={closeMobile} />
        ) : (
          <Link to={id ? '/images/history' : '/images'} onClick={closeMobile} />
        )
      case 'novels':
        if (onVideo) {
          return <FullPageLink href={id ? `/novels/${id}` : '/novels'} onClick={closeMobile} />
        }
        return id ? (
          <Link to='/novels/$novelId' params={{ novelId: id }} onClick={closeMobile} />
        ) : (
          <Link to='/novels' onClick={closeMobile} />
        )
    }
  }

  function renderItem(item: AppMenu['all'], id?: string) {
    const active = current === app && menu.selectedId === id
    return (
      <SidebarMenuItem key={id}>
        <SidebarMenuButton
          render={renderLink(id)}
          isActive={active}
          className={navButtonClass}
          title={item.title}
        >
          {item.icon ? (
            <item.icon />
          ) : (
            <span
              aria-hidden='true'
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                item.dot ??
                  (active
                    ? 'ml-1 bg-brand transition-colors'
                    : 'ml-1 bg-muted-foreground/40 transition-colors'),
              )}
            />
          )}
          <span className={cn('truncate', item.dot && 'min-w-0 flex-1')}>{item.label}</span>
          {item.count !== undefined ? <CountPill count={item.count} active={active} /> : null}
        </SidebarMenuButton>
      </SidebarMenuItem>
    )
  }

  return (
    <div key={app} className='animate-slide-right space-y-3'>
      <SidebarGroup className='p-0'>
        <SidebarGroupContent>
          <SidebarMenu className='gap-0.5'>{renderItem(menu.all)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      {menu.items.length > 0 ? (
        <SidebarGroup className='p-0'>
          <SidebarGroupLabel className='h-6 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground/55'>
            {menu.groupLabel}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className='gap-0.5'>
              {menu.items.map((item) => renderItem(item, item.id))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}
    </div>
  )
}
