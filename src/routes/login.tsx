import { createFileRoute, redirect } from '@tanstack/react-router'
import { Clapperboard, Command } from 'lucide-react'
import { z } from 'zod'

import { ThemeToggle } from '~/app/theme-toggle'
import { LoginForm } from '~/auth/login-form'
import { getSession, needsSetup } from '~/auth/session'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'

/** 登录后要跳回去的页面：只接受站内的绝对路径，免得被带到别的站点。 */
function safeRedirect(value: string | undefined) {
  return value && /^\/(?![/\\])/.test(value) && !value.startsWith('/login') ? value : '/'
}

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ redirect: z.string().optional() }),
  loaderDeps: ({ search }) => ({ redirect: search.redirect }),
  loader: async ({ deps }) => {
    const session = await getSession()
    if (session) {
      throw redirect({ href: safeRedirect(deps.redirect) })
    }
    return { setup: await needsSetup() }
  },
  component: LoginPage,
})

function LoginPage() {
  const { setup } = Route.useLoaderData()
  const { redirect } = Route.useSearch()

  return (
    <main className='bg-dot-grid relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-background p-6'>
      {/* 氛围柔光背景 */}
      <div
        aria-hidden='true'
        className='animate-ambient pointer-events-none absolute -top-32 left-1/2 h-96 w-[38rem] -translate-x-1/2 rounded-full bg-brand/20 blur-[120px]'
      />
      <div
        aria-hidden='true'
        className='pointer-events-none absolute right-1/4 -bottom-40 h-72 w-96 rounded-full bg-violet-500/10 blur-[110px]'
      />
      <ThemeToggle className='absolute top-5 right-5 z-20 size-9 rounded-[10px]' />

      <div className='animate-enter relative z-10 flex w-full max-w-sm flex-col items-center gap-6'>
        <div className='flex flex-col items-center gap-2.5 text-center'>
          <div className='flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-indigo-400 text-brand-foreground shadow-xl ring-1 shadow-brand/30 ring-white/25'>
            <Command className='size-6' />
          </div>
          <span className='text-lg font-semibold tracking-tight'>langliu</span>
        </div>

        <Card className='card-surface w-full border border-border/70 bg-card/85 shadow-2xl ring-0 backdrop-blur-xl'>
          <CardHeader className='space-y-1 pb-2'>
            <CardTitle className='text-lg tracking-tight'>
              {setup ? '创建管理员账号' : '欢迎回来'}
            </CardTitle>
            <CardDescription>
              {setup ? '还没有账号，先创建第一个管理员入口。' : '使用邮箱和密码登录个人工作台。'}
            </CardDescription>
          </CardHeader>
          <CardContent className='pt-2'>
            <LoginForm setup={setup} redirectTo={safeRedirect(redirect)} />
          </CardContent>
        </Card>

        <a
          href='/video'
          className='inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-3.5 py-1.5 text-xs text-muted-foreground backdrop-blur transition-colors hover:border-brand/40 hover:text-foreground'
        >
          <Clapperboard className='size-3.5 text-brand' />
          先去逛逛影视导航
        </a>
      </div>
    </main>
  )
}
