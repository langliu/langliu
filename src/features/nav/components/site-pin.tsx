import { useRouter } from '@tanstack/react-router'
import { Pin } from 'lucide-react'
import { useState } from 'react'

import { Button } from '~/components/ui/button'
import { toast } from '~/components/ui/toast'

import { siteLimit } from '../frequent'
import { recordSiteVisit, setSitePin } from '../functions'
import type { NavLinkItem } from '../model'

export function trackVisit(id: string) {
  // Opening the external site must not depend on analytics succeeding.
  void recordSiteVisit({ data: id }).catch(() => {})
}

export function SitePin({ link }: { link: NavLinkItem }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const pinned = link.pinnedAt !== null
  const title = pinned ? '取消置顶' : '置顶到工作台'
  async function toggle() {
    setBusy(true)
    try {
      if (!(await setSitePin({ data: { id: link.id, pinned: !pinned } }))) {
        toast.add({ type: 'error', title: `最多置顶 ${siteLimit} 个站点，请先取消一个置顶` })
        return
      }
      await router.invalidate()
    } catch {
      toast.add({ type: 'error', title: '置顶设置失败，请重试' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      variant='ghost'
      size='icon-xs'
      disabled={busy}
      onClick={toggle}
      title={title}
      aria-label={`${title}：${link.title}`}
      aria-pressed={pinned}
      className='shrink-0 text-muted-foreground aria-pressed:text-brand'
    >
      <Pin className={pinned ? 'fill-current' : undefined} />
    </Button>
  )
}
