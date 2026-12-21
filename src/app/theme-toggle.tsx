import { useLoaderData } from '@tanstack/react-router'
import { Moon, Sun } from 'lucide-react'
import type { ComponentProps } from 'react'

import { cn } from '~/lib/utils'

import { useAppTheme, writeAppTheme, type AppTheme } from './theme'

/** 跟随根路由 loader 带来的服务端主题做首屏渲染，hydration 之后以 localStorage 为准。 */
export function useRootTheme(): AppTheme {
  const { theme } = useLoaderData({ from: '__root__' })
  return useAppTheme(theme)
}

export function themeToggleLabel(theme: AppTheme): string {
  return theme === 'dark' ? '切换到白天模式' : '切换到黑夜模式'
}

/** 日 / 月图标，依据 <html> 上的 .dark 旋转交替显示。 */
export function ThemeIcon({ className }: { className?: string }) {
  return (
    <span className={cn('relative block size-4', className)} aria-hidden='true' data-theme-icon=''>
      <Sun className='size-4 scale-100 rotate-0 transition-all duration-300 dark:scale-0 dark:-rotate-90' />
      <Moon className='absolute inset-0 size-4 scale-0 rotate-90 transition-all duration-300 dark:scale-100 dark:rotate-0' />
    </span>
  )
}

export function ThemeToggle({ className, ...props }: ComponentProps<'button'>) {
  const theme = useRootTheme()
  const label = themeToggleLabel(theme)
  return (
    <button
      type='button'
      aria-label={label}
      title={label}
      onClick={() => writeAppTheme(theme === 'dark' ? 'light' : 'dark')}
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground/75 transition-colors hover:bg-foreground/10 hover:text-foreground',
        className,
      )}
      {...props}
    >
      <ThemeIcon />
    </button>
  )
}
