import {
  BookOpen,
  Clapperboard,
  Compass,
  Folder,
  LayoutGrid,
  House,
  Library,
  MapIcon,
  PanelsTopLeft,
  Rss,
  History,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'

import { countCategoryLinks, type NavCategory } from '~/features/nav/model'
import { novelStatusDot } from '~/features/novels/components/status-dot'
import type { NovelSummary } from '~/features/novels/model'
import type { RssFeedSummary } from '~/features/rss/model'
import { totalResources } from '~/features/video/catalog'
import { videoChannels } from '~/features/video/channels'

export const apps = [
  { key: 'dashboard', label: '工作台', icon: House, authOnly: true },
  { key: 'nav', label: '个人导航', icon: Compass, authOnly: true },
  { key: 'novels', label: '小说书架', icon: BookOpen, authOnly: true },
  {
    key: 'plan',
    label: '项目管理',
    icon: PanelsTopLeft,
    authOnly: true,
  },
  { key: 'rss', label: 'RSS 订阅', icon: Rss, authOnly: true },
  { key: 'image', label: 'AI 生图', icon: Sparkles, authOnly: true },
  {
    key: 'video',
    label: '影视导航',
    icon: Clapperboard,
    authOnly: false,
  },
  { key: 'settings', label: '设置', icon: Settings, authOnly: true },
] as const

export type AppKey = (typeof apps)[number]['key']

export type SidebarData = {
  /** 未登录访问公开页时为 null */
  email: string | null
  board: NavCategory[]
  novels: NovelSummary[]
  projects?: { id: string; name: string; taskCount: number }[]
  rss?: { feeds: Pick<RssFeedSummary, 'id' | 'title' | 'unreadCount'>[]; unread: number }
  imageCount?: number
}

export function currentApp(pathname: string): AppKey {
  if (pathname === '/dashboard') return 'dashboard'
  if (pathname === '/settings') return 'settings'
  if (pathname === '/nav') return 'nav'
  if (pathname.startsWith('/novels')) return 'novels'
  if (pathname === '/video') return 'video'
  if (pathname === '/plan') return 'plan'
  if (pathname.startsWith('/rss')) return 'rss'
  if (pathname.startsWith('/images')) return 'image'
  return 'nav'
}

type MenuItem = {
  label: string
  count?: number
  title?: string
  icon?: LucideIcon
  dot?: string
}

export type AppMenu = {
  subtitle: string
  all: MenuItem
  groupLabel: string
  items: (MenuItem & { id: string })[]
  /** 未指定或筛选项已删除时高亮「全部」。 */
  selectedId?: string
}

function selected(items: { id: string }[], value: string | null) {
  return items.find(({ id }) => id === value)?.id
}

/** 只为当前预览的应用生成菜单。预览另一个应用不触发页面数据请求。 */
export function getAppMenu(
  app: AppKey,
  { board, novels, projects = [], rss, imageCount }: SidebarData,
  { pathname, searchStr, hash }: { pathname: string; searchStr: string; hash: string },
): AppMenu {
  const search = new URLSearchParams(searchStr)
  switch (app) {
    case 'dashboard':
      return {
        subtitle: '个人工作台',
        all: { label: '今日概览', icon: LayoutGrid },
        groupLabel: '快捷入口',
        items: apps
          .filter((item) => item.key !== 'dashboard' && item.key !== 'settings')
          .map(({ key, label, icon }) => ({ id: key, label, icon })),
      }
    case 'nav': {
      const items = board.map((cat) => ({
        id: cat.id,
        label: cat.name,
        count: countCategoryLinks(cat),
        icon: Folder,
      }))
      const count = items.reduce((sum, item) => sum + item.count, 0)
      return {
        subtitle: `${items.length} 个分类 · ${count} 个站点`,
        all: { label: '全部站点', count, icon: LayoutGrid },
        groupLabel: '分类目录',
        items,
        selectedId: selected(items, search.get('cat')),
      }
    }
    case 'novels':
      return {
        subtitle: `${novels.length} 本收藏`,
        all: { label: '全部小说', count: novels.length, icon: Library },
        groupLabel: '我的书架',
        items: novels.map(({ id, name, status, chapterCount }) => ({
          id,
          label: name,
          count: chapterCount,
          dot: novelStatusDot[status],
        })),
        selectedId: pathname.split('/')[2],
      }
    case 'plan': {
      const count = projects.length
        ? projects.reduce((sum, item) => sum + item.taskCount, 0)
        : undefined
      return {
        subtitle:
          pathname === '/plan'
            ? `${projects.length} 个项目${count === undefined ? '' : ' · ' + count + ' 项任务'}`
            : '个人工作台',
        all: { label: '全部任务', count, icon: LayoutGrid },
        groupLabel: '我的项目',
        items: projects.map(({ id, name, taskCount }) => ({
          id,
          title: name,
          label: name,
          count: taskCount,
          icon: Folder,
        })),
        selectedId: selected(projects, search.get('project')),
      }
    }
    case 'rss': {
      const feeds = rss?.feeds ?? []
      return {
        subtitle: rss ? `${feeds.length} 个订阅源 · ${rss.unread} 篇未读` : '聚合外站更新',
        all: { label: '全部文章', icon: Rss },
        groupLabel: '我的订阅源',
        items: feeds.map(({ id, title, unreadCount }) => ({
          id,
          title,
          label: title,
          count: unreadCount,
        })),
        selectedId: selected(feeds, search.get('feed')),
      }
    }
    case 'image':
      return {
        subtitle: 'Seedream · Muse · Grok · MAI · 百炼',
        all: { label: '生成结果', icon: Sparkles },
        groupLabel: '图库',
        items: [{ id: 'history', label: '历史任务', count: imageCount, icon: History }],
        selectedId: pathname === '/images/history' ? 'history' : undefined,
      }
    case 'settings':
      return {
        subtitle: '全局设置',
        all: { label: 'AI 生图服务', icon: Sparkles },
        groupLabel: '',
        items: [],
      }
    case 'video':
      return {
        subtitle: `${videoChannels.length} 个频道 · ${totalResources} 项资源`,
        all: { label: '全部影视', count: totalResources, icon: MapIcon },
        groupLabel: '资源频道',
        items: videoChannels,
        selectedId: hash && hash !== 'top' ? hash : undefined,
      }
  }
}
