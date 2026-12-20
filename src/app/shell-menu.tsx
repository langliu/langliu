import { useMatches } from '@tanstack/react-router'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import type { SidebarData } from './navigation'

/** 页面加载器带出的菜单数据；工作台外壳取离当前页面最近的一份。 */
export type ShellMenu = Pick<SidebarData, 'projects' | 'rss' | 'imageCount'>

type Publish = (menu: ShellMenu | undefined) => void

const PublishContext = createContext<Publish | null>(null)
const LiveContext = createContext<ShellMenu | undefined>(undefined)
const EMPTY_MENU: ShellMenu = {}

function nearestMenu(matches: Array<{ loaderData?: unknown }>): ShellMenu | undefined {
  for (let index = matches.length - 1; index >= 0; index--) {
    const { menu } = (matches[index]?.loaderData ?? {}) as { menu?: ShellMenu }
    if (menu) return menu
  }
  return undefined
}

export function ShellMenuProvider({ children }: { children: ReactNode }) {
  // 页面在阅读过程中改了计数，先在这里更新侧栏；加载器下次取回新数据后以它为准
  const [live, setLive] = useState<ShellMenu>()
  const publish = useCallback<Publish>((menu) => setLive(menu), [])
  return (
    <PublishContext.Provider value={publish}>
      <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
    </PublishContext.Provider>
  )
}

export function useShellMenu(): ShellMenu {
  const loaded = useMatches({ select: nearestMenu }) ?? EMPTY_MENU
  const live = useContext(LiveContext)
  return useMemo(() => ({ ...loaded, ...live }), [loaded, live])
}

/** 页面把最新计数交给外壳。传入的对象需要保持稳定（useMemo），离开页面时自动清空。 */
export function usePublishShellMenu(menu: ShellMenu | undefined) {
  const publish = useContext(PublishContext)
  useEffect(() => {
    publish?.(menu)
    return () => publish?.(undefined)
  }, [publish, menu])
}
