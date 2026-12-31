import { useRouter } from '@tanstack/react-router'
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react'
import { type FormEvent, useState } from 'react'

import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { toast } from '~/components/ui/toast'

import { authClient } from './client'
import { clearSessionCache } from './session'

export function LoginForm({ setup, redirectTo = '/' }: { setup: boolean; redirectTo?: string }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)

    const result = setup
      ? await authClient.signUp.email({
          email,
          password,
          name: email.split('@')[0] || 'me',
        })
      : await authClient.signIn.email({ email, password })

    setPending(false)

    if (result.error) {
      setError(result.error.message || '登录失败，请检查邮箱或密码')
      return
    }

    toast.add({
      title: setup ? '账号创建成功' : '登录成功',
      type: 'success',
    })
    clearSessionCache()
    await router.invalidate()
    await router.navigate({ href: redirectTo })
  }

  return (
    <form className='grid gap-4' onSubmit={onSubmit}>
      <div className='grid gap-1.5'>
        <Label htmlFor='email' className='text-xs text-muted-foreground'>
          邮箱
        </Label>
        <div className='relative'>
          <Mail className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground/70' />
          <Input
            id='email'
            type='email'
            autoComplete='email'
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder='you@example.com'
            className='h-10 pl-9'
          />
        </div>
      </div>

      <div className='grid gap-1.5'>
        <Label htmlFor='password' className='text-xs text-muted-foreground'>
          密码
        </Label>
        <div className='relative'>
          <Lock className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground/70' />
          <Input
            id='password'
            type={showPassword ? 'text' : 'password'}
            autoComplete={setup ? 'new-password' : 'current-password'}
            required
            minLength={8}
            placeholder={setup ? '至少 8 位密码' : '输入密码'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className='h-10 pr-10 pl-9'
          />
          <button
            type='button'
            aria-label={showPassword ? '隐藏密码' : '显示密码'}
            onClick={() => setShowPassword((value) => !value)}
            className='absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground'
          >
            {showPassword ? <EyeOff className='size-4' /> : <Eye className='size-4' />}
          </button>
        </div>
      </div>

      {error ? (
        <div
          role='alert'
          className='animate-fade flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive'
        >
          <AlertCircle className='mt-0.5 size-3.5 shrink-0' />
          <span>{error}</span>
        </div>
      ) : null}

      <Button
        type='submit'
        size='lg'
        className='mt-1 h-10 w-full bg-gradient-to-r from-brand to-indigo-400 text-brand-foreground shadow-md shadow-brand/25 transition-all hover:opacity-95'
        disabled={pending}
      >
        {pending ? <Loader2 className='animate-spin' /> : null}
        {pending ? '请稍候…' : setup ? '创建账号' : '登录'}
      </Button>
    </form>
  )
}
