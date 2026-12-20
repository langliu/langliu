import { Link, useRouter } from '@tanstack/react-router'
import { CircleAlert, FileQuestion, House, RotateCcw } from 'lucide-react'

import { Button } from '~/components/ui/button'

const frame = 'flex flex-col items-center gap-3 px-6 py-24 text-center'
const icon = 'size-10 text-muted-foreground'

/** 加载器找不到数据，或地址在应用里没有对应页面。显示在原本页面所在的位置。 */
export function NotFoundStatus() {
  return (
    <div className={frame}>
      <FileQuestion className={icon} aria-hidden />
      <h1 className='text-lg font-semibold'>页面不存在</h1>
      <p className='max-w-sm text-sm text-muted-foreground'>链接可能有误，或者内容已经被删除。</p>
      <Button render={<Link to='/' />} variant='outline' className='mt-2'>
        <House data-icon />
        回到首页
      </Button>
    </div>
  )
}

/** 地址不属于应用里的任何页面时整屏显示。 */
export function GlobalNotFound() {
  return (
    <div className='grid min-h-dvh place-items-center'>
      <NotFoundStatus />
    </div>
  )
}

/** 页面加载失败。重试会重新执行加载器并清掉这次错误。 */
export function ErrorStatus({ error }: { error: unknown }) {
  const router = useRouter()
  return (
    <div className={frame}>
      <CircleAlert className={icon} aria-hidden />
      <h1 className='text-lg font-semibold'>内容没有加载出来</h1>
      <p className='max-w-sm text-sm text-muted-foreground'>可以重试一次，或者先回到首页。</p>
      <div className='mt-2 flex gap-2'>
        <Button onClick={() => void router.invalidate()}>
          <RotateCcw data-icon />
          重试
        </Button>
        <Button render={<Link to='/' />} variant='outline'>
          <House data-icon />
          回到首页
        </Button>
      </div>
      {import.meta.env.DEV ? (
        <pre className='mt-6 max-w-xl overflow-auto rounded-lg bg-muted p-3 text-left font-mono text-xs text-muted-foreground'>
          {messageOf(error)}
        </pre>
      ) : null}
    </div>
  )
}

function messageOf(error: unknown): string {
  if (typeof error === 'object' && error && 'message' in error) return String(error.message)
  return String(error)
}
