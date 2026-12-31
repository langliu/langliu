import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Separator } from '~/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import { Switch } from '~/components/ui/switch'
import { toast } from '~/components/ui/toast'
import { cn } from '~/lib/utils'

import { splitBookBlocks } from '../blocks'
import {
  type ChapterContent,
  type ChapterSummary,
  formatWords,
  type BookDetail,
  readingOrder,
} from '../model'
import {
  FONT_KEY,
  PREFS_KEY,
  type ReaderSnapshot,
  readerCookie,
  READER_STORAGE_EVENT,
} from '../reader-storage'
import { ReaderCodeBlock } from './reader-code-block'

const DEFAULT_FONT = 18
const MIN_FONT = 14
const MAX_FONT = 28

type ReaderTheme = 'dark' | 'midnight' | 'sepia' | 'light' | 'forest'
type SpacingOption = 'compact' | 'normal' | 'relaxed'
type WidthOption = 'narrow' | 'standard' | 'wide'
type FontFamilyOption = 'serif' | 'sans'

type ReaderPrefs = {
  theme: ReaderTheme
  lineHeight: SpacingOption
  paragraphSpacing: SpacingOption
  width: WidthOption
  fontFamily: FontFamilyOption
  firstLineIndent: boolean
  paperMode: boolean
}

type ReaderBookmark = {
  id: string
  chapterId: string
  chapterIndex: number
  chapterTitle: string
  /** 0 - 1 之间的章节内滚动比例 */
  scrollRatio: number
  excerpt: string
  createdAt: number
}

const DEFAULT_PREFS: ReaderPrefs = {
  theme: 'dark',
  lineHeight: 'normal',
  paragraphSpacing: 'normal',
  width: 'standard',
  fontFamily: 'serif',
  firstLineIndent: true,
  paperMode: true,
}

const THEME_CONFIG: Record<
  ReaderTheme,
  {
    label: string
    isDark: boolean
    swatch: string
    page: string
    paper: string
    header: string
    dock: string
    article: string
    muted: string
    card: string
  }
> = {
  dark: {
    label: '深邃夜色',
    isDark: true,
    swatch: 'bg-[#121218] border-white/20',
    page: 'bg-[#09090d] text-zinc-100',
    paper: 'bg-[#111117] border-white/[0.07] shadow-[0_24px_80px_-32px_rgba(0,0,0,0.9)]',
    header: 'border-white/[0.08] bg-[#0b0b10]/85 text-zinc-100',
    dock: 'border-white/10 bg-[#14141c]/90 text-zinc-200 shadow-xl',
    article: 'text-zinc-200/90',
    muted: 'text-zinc-400',
    card: 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]',
  },
  midnight: {
    label: '墨蓝午夜',
    isDark: true,
    swatch: 'bg-[#131d33] border-sky-400/30',
    page: 'bg-[#0b1120] text-slate-100',
    paper: 'bg-[#11192c] border-sky-200/[0.08] shadow-[0_24px_80px_-32px_rgba(2,6,23,0.95)]',
    header: 'border-sky-200/[0.08] bg-[#0b1120]/85 text-slate-100',
    dock: 'border-sky-200/12 bg-[#131d33]/90 text-slate-200 shadow-xl',
    article: 'text-slate-200/92',
    muted: 'text-slate-400',
    card: 'border-sky-200/[0.08] bg-sky-200/[0.03] hover:bg-sky-200/[0.07]',
  },
  sepia: {
    label: '羊皮护眼',
    isDark: false,
    swatch: 'bg-[#f4ebd7] border-[#cbb893]',
    page: 'bg-[#ebe1c9] text-[#3a2f21]',
    paper: 'bg-[#f7f0e0] border-[#dfd2b6] shadow-[0_20px_60px_-28px_rgba(84,64,34,0.28)]',
    header: 'border-[#dcd0b4] bg-[#f4ebd7]/88 text-[#3a2f21]',
    dock: 'border-[#d6c8a8] bg-[#f7f0e0]/95 text-[#493b2a] shadow-lg',
    article: 'text-[#362c1f]/95',
    muted: 'text-[#7c6b55]',
    card: 'border-[#dfd2b6] bg-[#efe5ce]/70 hover:bg-[#e8dcbf]',
  },
  light: {
    label: '清爽纸白',
    isDark: false,
    swatch: 'bg-[#ffffff] border-zinc-300',
    page: 'bg-[#f2f3f7] text-zinc-900',
    paper: 'bg-white border-zinc-200/90 shadow-[0_20px_60px_-28px_rgba(15,23,42,0.14)]',
    header: 'border-zinc-200/80 bg-white/88 text-zinc-900',
    dock: 'border-zinc-200 bg-white/95 text-zinc-700 shadow-lg',
    article: 'text-zinc-800',
    muted: 'text-zinc-500',
    card: 'border-zinc-200/90 bg-zinc-50/80 hover:bg-zinc-100/90',
  },
  forest: {
    label: '幽林护眼',
    isDark: true,
    swatch: 'bg-[#162820] border-emerald-400/30',
    page: 'bg-[#0e1914] text-[#d6e5da]',
    paper: 'bg-[#14231c] border-emerald-200/[0.08] shadow-[0_24px_80px_-32px_rgba(0,0,0,0.85)]',
    header: 'border-emerald-200/[0.09] bg-[#0e1914]/88 text-[#d6e5da]',
    dock: 'border-emerald-200/12 bg-[#162820]/92 text-[#cde0d2] shadow-xl',
    article: 'text-[#cde0d2]/95',
    muted: 'text-[#84a18e]',
    card: 'border-emerald-200/[0.08] bg-emerald-200/[0.03] hover:bg-emerald-200/[0.07]',
  },
}

const LINE_HEIGHT_MAP: Record<SpacingOption, { label: string; value: number }> = {
  compact: { label: '紧凑', value: 1.75 },
  normal: { label: '适中', value: 2.0 },
  relaxed: { label: '宽松', value: 2.3 },
}

const PARAGRAPH_GAP_MAP: Record<SpacingOption, { label: string; className: string }> = {
  compact: { label: '紧凑', className: 'space-y-3' },
  normal: { label: '适中', className: 'space-y-5' },
  relaxed: { label: '宽松', className: 'space-y-7' },
}

const WIDTH_MAP: Record<WidthOption, { label: string; className: string }> = {
  narrow: { label: '窄版', className: 'max-w-2xl' },
  standard: { label: '标准', className: 'max-w-[46rem]' },
  wide: { label: '宽版', className: 'max-w-4xl' },
}

function scrollStorageKey(bookId: string) {
  return `novel:scroll:${bookId}`
}

function bookmarkStorageKey(bookId: string) {
  return `novel:bookmarks:${bookId}`
}

function subscribeReaderStorage(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange)
  window.addEventListener(READER_STORAGE_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', onStoreChange)
    window.removeEventListener(READER_STORAGE_EVENT, onStoreChange)
  }
}

function writeReaderStorage(key: string, value: string) {
  localStorage.setItem(key, value)
  const cookie = readerCookie(key, value)
  if (cookie) document.cookie = cookie
  window.dispatchEvent(new Event(READER_STORAGE_EVENT))
}

/** 把 localStorage 里的设置重新镜像到 cookie，让下次刷新时 SSR 能直接读到。 */
function syncReaderCookies() {
  for (const key of [FONT_KEY, PREFS_KEY]) {
    const cookie = readerCookie(key, localStorage.getItem(key))
    if (cookie) document.cookie = cookie
  }
}

/** serverValue 是服务端渲染时用的值（来自 cookie 镜像），水合时 React 会先用它，保证和 SSR 输出一致。 */
function useReaderStorageValue(key: string, serverValue: string | null): string | null {
  return useSyncExternalStore(
    subscribeReaderStorage,
    () => localStorage.getItem(key),
    () => serverValue,
  )
}

function parseFontSize(raw: string | null): number {
  const savedFont = Number(raw)
  return savedFont >= MIN_FONT && savedFont <= MAX_FONT ? savedFont : DEFAULT_FONT
}

function parseReaderPrefs(raw: string | null): ReaderPrefs {
  if (!raw) {
    return DEFAULT_PREFS
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>
    return {
      theme: parsed.theme && parsed.theme in THEME_CONFIG ? parsed.theme : DEFAULT_PREFS.theme,
      lineHeight:
        parsed.lineHeight && parsed.lineHeight in LINE_HEIGHT_MAP
          ? parsed.lineHeight
          : DEFAULT_PREFS.lineHeight,
      paragraphSpacing:
        parsed.paragraphSpacing && parsed.paragraphSpacing in PARAGRAPH_GAP_MAP
          ? parsed.paragraphSpacing
          : DEFAULT_PREFS.paragraphSpacing,
      width: parsed.width && parsed.width in WIDTH_MAP ? parsed.width : DEFAULT_PREFS.width,
      fontFamily:
        parsed.fontFamily === 'sans' || parsed.fontFamily === 'serif'
          ? parsed.fontFamily
          : DEFAULT_PREFS.fontFamily,
      firstLineIndent:
        typeof parsed.firstLineIndent === 'boolean'
          ? parsed.firstLineIndent
          : DEFAULT_PREFS.firstLineIndent,
      paperMode: typeof parsed.paperMode === 'boolean' ? parsed.paperMode : DEFAULT_PREFS.paperMode,
    }
  } catch {
    return DEFAULT_PREFS
  }
}

function parseBookmarks(raw: string | null): ReaderBookmark[] {
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ReaderBookmark[]) : []
  } catch {
    return []
  }
}

type LocalScrollState = {
  chapterId: string
  ratio: number
  blockIndex: number | null
  updatedAt: number
}

function parseLocalScroll(raw: string | null): LocalScrollState | null {
  if (!raw) {
    return null
  }
  try {
    const parsed = JSON.parse(raw) as {
      chapterId?: unknown
      ratio?: unknown
      blockIndex?: unknown
      updatedAt?: unknown
    }
    if (typeof parsed.chapterId !== 'string' || typeof parsed.ratio !== 'number') {
      return null
    }
    return {
      chapterId: parsed.chapterId,
      ratio: Math.min(1, Math.max(0, parsed.ratio)),
      blockIndex:
        typeof parsed.blockIndex === 'number' &&
        Number.isInteger(parsed.blockIndex) &&
        parsed.blockIndex >= 0
          ? parsed.blockIndex
          : null,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    }
  } catch {
    return null
  }
}

function findVisibleBlockIndex(article: HTMLElement | null): number | null {
  if (!article) {
    return null
  }
  const children = article.children
  if (children.length === 0) {
    return null
  }
  if (window.scrollY < 48) {
    return 0
  }
  const anchorY = 80
  for (let i = 0; i < children.length; i++) {
    const rect = children[i].getBoundingClientRect()
    if (rect.bottom > anchorY) {
      return i
    }
  }
  return children.length - 1
}

function progressSignature(
  chapterId: string,
  scrollRatio: number,
  blockIndex: number | null,
): string {
  return `${chapterId}:${Math.round(scrollRatio * 1000)}:${blockIndex ?? -1}`
}

async function postReadingProgress(payload: {
  bookId: string
  chapterId: string
  scrollRatio: number
  blockIndex: number | null
}): Promise<boolean> {
  try {
    const response = await fetch('/api/book-progress', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    })
    return response.ok
  } catch {
    // 网络抖动时返回 false，保留未同步状态以便后续重试
    return false
  }
}

export function Reader({
  detail,
  chapter,
  serverSnapshot,
}: {
  detail: BookDetail
  chapter: ChapterContent
  /** 服务端渲染时读到的设置；客户端导航时没有，为 null */
  serverSnapshot: ReaderSnapshot | null
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()

  const [tocOpen, setTocOpen] = useState(false)
  const [tocTab, setTocTab] = useState<'toc' | 'bookmarks'>('toc')
  const [tocReversed, setTocReversed] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tocQuery, setTocQuery] = useState('')
  const rawFont = useReaderStorageValue(FONT_KEY, serverSnapshot?.font ?? null)
  const rawPrefs = useReaderStorageValue(PREFS_KEY, serverSnapshot?.prefs ?? null)
  const rawBookmarks = useReaderStorageValue(bookmarkStorageKey(detail.id), null)
  const fontSize = useMemo(() => parseFontSize(rawFont), [rawFont])
  const prefs = useMemo(() => parseReaderPrefs(rawPrefs), [rawPrefs])
  const bookmarks = useMemo(() => parseBookmarks(rawBookmarks), [rawBookmarks])
  const [scrollProgress, setScrollProgress] = useState(0)
  const [chromeVisible, setChromeVisible] = useState(true)
  const [scrolledPastHeader, setScrolledPastHeader] = useState(false)
  const [showBackTop, setShowBackTop] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [zoomImage, setZoomImage] = useState<{ src: string; alt: string } | null>(null)

  const activeTocItemRef = useRef<HTMLAnchorElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const articleRef = useRef<HTMLElement>(null)
  const lastScrollYRef = useRef(0)
  const pendingScrollRatioRef = useRef<number | null>(null)
  const scrollSaveTimerRef = useRef<number | null>(null)
  const cloudSyncTimerRef = useRef<number | null>(null)
  const restoringRef = useRef(false)
  const latestProgressRef = useRef<{
    bookId: string
    chapterId: string
    scrollRatio: number
    blockIndex: number | null
  } | null>(null)
  const lastSyncedSigRef = useRef<string | null>(
    detail.readingProgress
      ? progressSignature(
          detail.readingProgress.chapterId,
          detail.readingProgress.scrollRatio,
          detail.readingProgress.blockIndex,
        )
      : null,
  )

  const orderedChapters = useMemo(() => readingOrder(detail), [detail])
  const prevChapter = useMemo(
    () => (chapter.prevId ? (orderedChapters.find((c) => c.id === chapter.prevId) ?? null) : null),
    [orderedChapters, chapter.prevId],
  )
  const nextChapter = useMemo(
    () => (chapter.nextId ? (orderedChapters.find((c) => c.id === chapter.nextId) ?? null) : null),
    [orderedChapters, chapter.nextId],
  )
  const blocks = useMemo(() => splitBookBlocks(chapter.chapter.content), [chapter.chapter.content])
  const imageCount = useMemo(
    () => blocks.reduce((total, block) => total + (block.kind === 'image' ? 1 : 0), 0),
    [blocks],
  )

  const currentChapterBookmark = useMemo(
    () => bookmarks.find((item) => item.chapterId === chapter.chapter.id) ?? null,
    [bookmarks, chapter.chapter.id],
  )

  // 老用户的设置只存在 localStorage 里（cookie 镜像是后加的），挂载时补写一次，下次刷新就不会闪
  useEffect(() => {
    syncReaderCookies()
  }, [])

  // 后台预加载下一章与上一章，翻页零等待
  useEffect(() => {
    if (chapter.nextId) {
      void router
        .preloadRoute({
          to: '/books/$bookId/read/$chapterId',
          params: { bookId: detail.id, chapterId: chapter.nextId },
        })
        .catch(() => {})
    }
    if (chapter.prevId) {
      void router
        .preloadRoute({
          to: '/books/$bookId/read/$chapterId',
          params: { bookId: detail.id, chapterId: chapter.prevId },
        })
        .catch(() => {})
    }
  }, [router, detail.id, chapter.nextId, chapter.prevId])

  const flushCloudProgress = useCallback(async () => {
    if (cloudSyncTimerRef.current != null) {
      window.clearTimeout(cloudSyncTimerRef.current)
      cloudSyncTimerRef.current = null
    }
    const payload = latestProgressRef.current
    if (!payload) {
      return
    }
    const sig = progressSignature(payload.chapterId, payload.scrollRatio, payload.blockIndex)
    if (sig === lastSyncedSigRef.current) {
      return
    }
    const ok = await postReadingProgress(payload)
    if (ok) {
      lastSyncedSigRef.current = sig
    }
  }, [])

  // 章节变化时恢复上次阅读位置（优先云端与本地较新者，并用块索引抵抗插图懒加载偏移）并同步进度
  useEffect(() => {
    localStorage.setItem(`novel:last:${detail.id}`, chapter.chapter.id)

    const explicitRatio = pendingScrollRatioRef.current
    pendingScrollRatioRef.current = null

    let targetRatio = 0
    let targetBlockIndex: number | null = 0

    if (explicitRatio != null) {
      targetRatio = explicitRatio
      targetBlockIndex = explicitRatio > 0 ? null : 0
    } else {
      const local = parseLocalScroll(localStorage.getItem(scrollStorageKey(detail.id)))
      const cloud = detail.readingProgress
      const localIsNewerThanCloud = Boolean(local && cloud && local.updatedAt > cloud.updatedAt)
      const localMatch = local?.chapterId === chapter.chapter.id ? local : null
      const cloudMatch =
        !localIsNewerThanCloud && cloud?.chapterId === chapter.chapter.id ? cloud : null

      if (cloudMatch && localMatch) {
        targetRatio = cloudMatch.scrollRatio
        targetBlockIndex = cloudMatch.blockIndex
      } else if (cloudMatch) {
        targetRatio = cloudMatch.scrollRatio
        targetBlockIndex = cloudMatch.blockIndex
      } else if (localMatch) {
        targetRatio = localMatch.ratio
        targetBlockIndex = localMatch.blockIndex
      }
    }

    const shouldRestore =
      (targetBlockIndex != null && targetBlockIndex > 0) ||
      (targetRatio > 0.02 && targetRatio < 0.99)

    restoringRef.current = shouldRestore
    latestProgressRef.current = {
      bookId: detail.id,
      chapterId: chapter.chapter.id,
      scrollRatio: shouldRestore ? targetRatio : 0,
      blockIndex: shouldRestore ? targetBlockIndex : 0,
    }

    localStorage.setItem(
      scrollStorageKey(detail.id),
      JSON.stringify({
        chapterId: chapter.chapter.id,
        ratio: shouldRestore ? targetRatio : 0,
        blockIndex: shouldRestore ? targetBlockIndex : 0,
        updatedAt: Date.now(),
      }),
    )

    // 切换到新章节或显式跳转时立刻写一次云端记录，短章节不滚动也不会丢
    if (detail.readingProgress?.chapterId !== chapter.chapter.id || explicitRatio != null) {
      void flushCloudProgress()
    }

    let rafId: number | null = null
    let restoreReleaseRafId: number | null = null
    let settleTimer: number | null = null
    let imageWatchTimer: number | null = null
    let userInteracted = false

    const applyRestore = () => {
      restoringRef.current = true
      if (targetBlockIndex != null && targetBlockIndex > 0) {
        const blockEl = articleRef.current?.querySelector<HTMLElement>(
          `[data-block-index="${targetBlockIndex}"]`,
        )
        if (blockEl) {
          const top = Math.max(
            0,
            Math.round(blockEl.getBoundingClientRect().top + window.scrollY - 72),
          )
          window.scrollTo({ top, behavior: 'instant' })
          lastScrollYRef.current = top
          return
        }
      }
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight
      if (maxScroll > 0 && targetRatio > 0.02) {
        const top = Math.round(maxScroll * targetRatio)
        window.scrollTo({ top, behavior: 'instant' })
        lastScrollYRef.current = top
      }
    }

    const articleEl = articleRef.current
    const onUserInteract = () => {
      userInteracted = true
      restoringRef.current = false
    }
    const onImageLoad = (event: Event) => {
      if (userInteracted || !(event.target instanceof HTMLImageElement)) {
        return
      }
      applyRestore()
      if (restoreReleaseRafId != null) {
        cancelAnimationFrame(restoreReleaseRafId)
      }
      restoreReleaseRafId = requestAnimationFrame(() => {
        restoringRef.current = false
      })
    }

    if (shouldRestore) {
      rafId = requestAnimationFrame(() => {
        applyRestore()
        settleTimer = window.setTimeout(() => {
          restoringRef.current = false
        }, 180)
      })
      if (articleEl) {
        articleEl.addEventListener('load', onImageLoad, true)
        window.addEventListener('wheel', onUserInteract, { passive: true, once: true })
        window.addEventListener('touchstart', onUserInteract, { passive: true, once: true })
        window.addEventListener('keydown', onUserInteract, { passive: true, once: true })
        imageWatchTimer = window.setTimeout(() => {
          articleEl.removeEventListener('load', onImageLoad, true)
        }, 1800)
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' })
      lastScrollYRef.current = 0
      restoringRef.current = false
    }

    return () => {
      if (rafId != null) {
        cancelAnimationFrame(rafId)
      }
      if (restoreReleaseRafId != null) {
        cancelAnimationFrame(restoreReleaseRafId)
      }
      if (settleTimer != null) {
        window.clearTimeout(settleTimer)
      }
      if (imageWatchTimer != null) {
        window.clearTimeout(imageWatchTimer)
      }
      articleEl?.removeEventListener('load', onImageLoad, true)
      window.removeEventListener('wheel', onUserInteract)
      window.removeEventListener('touchstart', onUserInteract)
      window.removeEventListener('keydown', onUserInteract)
    }
  }, [detail.id, detail.readingProgress, chapter.chapter.id, flushCloudProgress])

  // 实时更新顶部进度条、自动隐藏顶栏与节流保存章节内滚动位置（本地 + 云端）
  // 翻章时仅清理旧章防抖定时器，避免旧章请求与新章同步发生并发覆盖
  useEffect(() => {
    function onScroll() {
      const scrollTop = window.scrollY
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0
      setScrollProgress(ratio)
      setScrolledPastHeader(scrollTop > 130)
      setShowBackTop(scrollTop > 420)

      const delta = scrollTop - lastScrollYRef.current
      if (scrollTop < 72) {
        setChromeVisible(true)
      } else if (delta > 16 && scrollTop > 140) {
        setChromeVisible(false)
      } else if (delta < -14) {
        setChromeVisible(true)
      }
      lastScrollYRef.current = scrollTop

      if (restoringRef.current) {
        return
      }

      const blockIndex = findVisibleBlockIndex(articleRef.current)
      latestProgressRef.current = {
        bookId: detail.id,
        chapterId: chapter.chapter.id,
        scrollRatio: ratio,
        blockIndex,
      }

      if (scrollSaveTimerRef.current != null) {
        window.clearTimeout(scrollSaveTimerRef.current)
      }
      scrollSaveTimerRef.current = window.setTimeout(() => {
        localStorage.setItem(
          scrollStorageKey(detail.id),
          JSON.stringify({
            chapterId: chapter.chapter.id,
            ratio,
            blockIndex,
            updatedAt: Date.now(),
          }),
        )
      }, 280)

      if (cloudSyncTimerRef.current != null) {
        window.clearTimeout(cloudSyncTimerRef.current)
      }
      cloudSyncTimerRef.current = window.setTimeout(() => {
        void flushCloudProgress()
      }, 1200)
    }

    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (scrollSaveTimerRef.current != null) {
        window.clearTimeout(scrollSaveTimerRef.current)
        scrollSaveTimerRef.current = null
      }
      if (cloudSyncTimerRef.current != null) {
        window.clearTimeout(cloudSyncTimerRef.current)
        cloudSyncTimerRef.current = null
      }
    }
  }, [detail.id, chapter.chapter.id, flushCloudProgress])

  // 切后台、关页或离开阅读器时兜底刷新最新阅读进度
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        void flushCloudProgress()
      }
    }

    function onPageHide() {
      void flushCloudProgress()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      void flushCloudProgress()
    }
  }, [flushCloudProgress])

  // 监听全屏状态变化
  useEffect(() => {
    function onFullscreenChange() {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  // 打开目录时自动滚动定位到当前章节
  useEffect(() => {
    if (!tocOpen || tocTab !== 'toc') {
      return
    }
    const timer = window.setTimeout(() => {
      activeTocItemRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [tocOpen, tocTab, tocReversed])

  const changeFont = useCallback((delta: number) => {
    const current = parseFontSize(localStorage.getItem(FONT_KEY))
    const next = Math.min(MAX_FONT, Math.max(MIN_FONT, current + delta))
    writeReaderStorage(FONT_KEY, String(next))
  }, [])

  const setFontDirect = useCallback((value: number) => {
    const next = Math.min(MAX_FONT, Math.max(MIN_FONT, value))
    writeReaderStorage(FONT_KEY, String(next))
  }, [])

  const updatePrefs = useCallback((patch: Partial<ReaderPrefs>) => {
    const current = parseReaderPrefs(localStorage.getItem(PREFS_KEY))
    writeReaderStorage(PREFS_KEY, JSON.stringify({ ...current, ...patch }))
  }, [])

  const toggleDayNight = useCallback(() => {
    const current = parseReaderPrefs(localStorage.getItem(PREFS_KEY))
    const nextTheme: ReaderTheme = THEME_CONFIG[current.theme].isDark ? 'sepia' : 'dark'
    writeReaderStorage(PREFS_KEY, JSON.stringify({ ...current, theme: nextTheme }))
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      void document.documentElement.requestFullscreen().catch(() => {})
    }
  }, [])

  const toggleBookmark = useCallback(() => {
    const existing = bookmarks.find((item) => item.chapterId === chapter.chapter.id)
    if (existing) {
      const next = bookmarks.filter((item) => item.id !== existing.id)
      writeReaderStorage(bookmarkStorageKey(detail.id), JSON.stringify(next))
      toast.add({ title: '已移除本章书签', type: 'info' })
      return
    }

    const firstText = blocks.find((block) => block.kind === 'text')?.text
    const excerpt = (firstText ?? chapter.chapter.title).slice(0, 48)
    const entry: ReaderBookmark = {
      id: `${chapter.chapter.id}:${Date.now()}`,
      chapterId: chapter.chapter.id,
      chapterIndex: chapter.index,
      chapterTitle: chapter.chapter.title,
      scrollRatio: scrollProgress,
      excerpt,
      createdAt: Date.now(),
    }
    const next = [entry, ...bookmarks]
    writeReaderStorage(bookmarkStorageKey(detail.id), JSON.stringify(next))
    toast.add({
      title: '已加入书签',
      description: `${chapter.chapter.title} · ${Math.round(scrollProgress * 100)}%`,
      type: 'success',
    })
  }, [
    bookmarks,
    chapter.chapter.id,
    chapter.chapter.title,
    chapter.index,
    detail.id,
    blocks,
    scrollProgress,
  ])

  const removeBookmark = useCallback(
    (id: string) => {
      const next = bookmarks.filter((item) => item.id !== id)
      writeReaderStorage(bookmarkStorageKey(detail.id), JSON.stringify(next))
    },
    [bookmarks, detail.id],
  )

  const jumpToBookmark = useCallback(
    (item: ReaderBookmark) => {
      setTocOpen(false)
      if (item.chapterId === chapter.chapter.id) {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight
        window.scrollTo({
          top: Math.round(Math.max(0, maxScroll) * item.scrollRatio),
          behavior: 'smooth',
        })
        return
      }
      pendingScrollRatioRef.current = item.scrollRatio
      void navigate({
        to: '/books/$bookId/read/$chapterId',
        params: { bookId: detail.id, chapterId: item.chapterId },
        replace: true,
      })
    },
    [chapter.chapter.id, detail.id, navigate],
  )

  // 键盘快捷键：←/→ 翻章，J/K 平滑翻屏，M 目录，B 书签，[ / ] 字号，F 全屏
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && zoomImage) {
        event.preventDefault()
        setZoomImage(null)
        return
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable]')
      ) {
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'm') {
        event.preventDefault()
        setTocTab('toc')
        setTocOpen((open) => !open)
        return
      }
      if (key === 'b') {
        event.preventDefault()
        toggleBookmark()
        return
      }
      if (key === 'f') {
        event.preventDefault()
        toggleFullscreen()
        return
      }
      if (event.key === '[') {
        event.preventDefault()
        changeFont(-1)
        return
      }
      if (event.key === ']') {
        event.preventDefault()
        changeFont(1)
        return
      }
      if (key === 'j') {
        event.preventDefault()
        window.scrollBy({ top: Math.round(window.innerHeight * 0.78), behavior: 'smooth' })
        return
      }
      if (key === 'k') {
        event.preventDefault()
        window.scrollBy({ top: -Math.round(window.innerHeight * 0.78), behavior: 'smooth' })
        return
      }
      const target =
        event.key === 'ArrowLeft'
          ? chapter.prevId
          : event.key === 'ArrowRight'
            ? chapter.nextId
            : null
      if (target) {
        pendingScrollRatioRef.current = 0
        void navigate({
          to: '/books/$bookId/read/$chapterId',
          params: { bookId: detail.id, chapterId: target },
          replace: true,
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    navigate,
    detail.id,
    chapter.prevId,
    chapter.nextId,
    changeFont,
    toggleBookmark,
    toggleFullscreen,
    zoomImage,
  ])

  function resetReaderSettings() {
    setFontDirect(DEFAULT_FONT)
    writeReaderStorage(PREFS_KEY, JSON.stringify(DEFAULT_PREFS))
    toast.add({ title: '已恢复默认阅读排版', type: 'info' })
  }

  // 轻点正文空白处切换沉浸顶栏/底栏显隐（划选文字或点击链接按钮时忽略）
  useEffect(() => {
    const el = mainRef.current
    if (!el) {
      return
    }
    function onClick(event: MouseEvent) {
      if (window.getSelection()?.toString()) {
        return
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('a, button, input, kbd, img, figure')
      ) {
        return
      }
      setChromeVisible((visible) => !visible)
    }
    el.addEventListener('click', onClick)
    return () => el.removeEventListener('click', onClick)
  }, [chapter.chapter.id])

  const themeStyle = THEME_CONFIG[prefs.theme]
  // 阅读器自带昼夜：根节点与两个抽屉（渲染在 body 末尾的 portal 里）都按当前排版主题局部声明主题变量，
  // 这样抽屉里的通用组件不会跟随应用级白天/黑夜设置，而始终与阅读页面一致
  const themeScope = themeStyle.isDark ? 'dark' : 'light'
  const overallPercent =
    detail.chapterCount > 0 ? Math.round((chapter.index / detail.chapterCount) * 100) : 0
  const chapterPercent = Math.round(scrollProgress * 100)
  const readMinutes = Math.max(1, Math.round(chapter.chapter.wordCount / 450))
  const normalizedTocQuery = tocQuery.trim().toLowerCase()

  const filteredLoose = useMemo(() => {
    const base = normalizedTocQuery
      ? detail.looseChapters.filter(
          (item) =>
            item.title.toLowerCase().includes(normalizedTocQuery) ||
            String(item.index).includes(normalizedTocQuery),
        )
      : detail.looseChapters
    return tocReversed ? [...base].reverse() : base
  }, [detail.looseChapters, normalizedTocQuery, tocReversed])

  const filteredVolumes = useMemo(() => {
    const base = normalizedTocQuery
      ? detail.volumes
          .map((volume) => ({
            ...volume,
            chapters: volume.chapters.filter(
              (item) =>
                item.title.toLowerCase().includes(normalizedTocQuery) ||
                volume.name.toLowerCase().includes(normalizedTocQuery) ||
                String(item.index).includes(normalizedTocQuery),
            ),
          }))
          .filter((volume) => volume.chapters.length > 0)
      : detail.volumes

    if (!tocReversed) {
      return base
    }
    return [...base].reverse().map((volume) => ({
      ...volume,
      chapters: [...volume.chapters].reverse(),
    }))
  }, [detail.volumes, normalizedTocQuery, tocReversed])

  const handleBack = useCallback(async () => {
    await flushCloudProgress()
    if (canGoBack) {
      router.history.back()
      return
    }
    await navigate({ to: '/books/$bookId', params: { bookId: detail.id } })
  }, [flushCloudProgress, canGoBack, router, navigate, detail.id])

  const handleChapterNavClick = () => {
    pendingScrollRatioRef.current = 0
  }

  return (
    <div
      className={cn(
        'relative flex min-h-svh flex-col transition-colors duration-300',
        themeScope,
        themeStyle.page,
      )}
    >
      {/* 顶部实时阅读进度细线（始终常驻） */}
      <div
        aria-hidden='true'
        className='pointer-events-none fixed inset-x-0 top-0 z-40 h-[2.5px] bg-current/[0.06]'
      >
        <div
          className='h-full bg-gradient-to-r from-brand via-indigo-400 to-sky-400 transition-[width] duration-150 ease-out'
          style={{ width: `${chapterPercent}%` }}
        />
      </div>

      {/* 顶部鼠标靠近感应区：隐藏顶栏时移到顶部自动呼出 */}
      <div
        aria-hidden='true'
        onMouseEnter={() => setChromeVisible(true)}
        className='fixed inset-x-0 top-0 z-20 hidden h-5 md:block'
      />

      {/* 智能自动隐藏顶栏 */}
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-2 border-b px-4 backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:px-6',
          themeStyle.header,
          chromeVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-full opacity-0',
        )}
      >
        <div className='flex min-w-0 items-center gap-2.5'>
          <Button
            variant='ghost'
            size='sm'
            className='shrink-0 text-current hover:bg-current/10 hover:text-current'
            onClick={() => void handleBack()}
          >
            <ArrowLeft />
            <span className='hidden sm:inline'>返回</span>
          </Button>
          <Separator orientation='vertical' className='h-4 opacity-20' />
          <div className='min-w-0'>
            <span className='block truncate text-sm font-semibold tracking-tight'>
              {detail.name}
            </span>
            {scrolledPastHeader ? (
              <span className={cn('animate-fade block truncate text-[11px]', themeStyle.muted)}>
                {chapter.chapter.title}
              </span>
            ) : null}
          </div>
        </div>

        <div className='flex shrink-0 items-center gap-1'>
          <span className={cn('mr-2 hidden text-xs tabular-nums md:inline', themeStyle.muted)}>
            第 {chapter.index} / {detail.chapterCount} 章 · {overallPercent}%
          </span>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={currentChapterBookmark ? '移除书签' : '加入书签'}
            title={currentChapterBookmark ? '移除书签 (B)' : '加入书签 (B)'}
            className={cn(
              'text-current hover:bg-current/10 hover:text-current',
              currentChapterBookmark && 'text-brand',
            )}
            onClick={toggleBookmark}
          >
            {currentChapterBookmark ? <BookmarkCheck /> : <Bookmark />}
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='快速切换日夜间主题'
            title='切换日/夜主题'
            className='text-current hover:bg-current/10 hover:text-current'
            onClick={toggleDayNight}
          >
            {themeStyle.isDark ? <Sun /> : <Moon />}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='text-current hover:bg-current/10 hover:text-current'
            onClick={() => setSettingsOpen(true)}
          >
            <SlidersHorizontal />
            <span className='hidden sm:inline'>排版</span>
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='border border-current/15 text-current hover:bg-current/10 hover:text-current'
            onClick={() => {
              setTocTab('toc')
              setTocOpen(true)
            }}
          >
            <List />
            <span className='hidden sm:inline'>目录</span>
          </Button>
        </div>
      </header>

      {/* 阅读主内容区：支持书页质感模式与无边沉浸模式 */}
      <div className='flex flex-1 justify-center px-0 pt-16 pb-24 sm:px-6 md:px-10 md:pt-20 md:pb-20'>
        <main
          ref={mainRef}
          key={chapter.chapter.id}
          className={cn(
            'animate-enter relative w-full transition-[max-width,background-color,border-color,padding] duration-300',
            WIDTH_MAP[prefs.width].className,
            prefs.paperMode
              ? cn(
                  'rounded-none border-y px-5 py-8 sm:rounded-2xl sm:border sm:px-10 sm:py-12 md:px-14 md:py-14',
                  themeStyle.paper,
                )
              : 'px-5 py-6 sm:px-8 md:py-10',
          )}
        >
          {/* 章节标题与元信息 */}
          <header className='space-y-3 border-b border-current/10 pb-7'>
            <div
              className={cn(
                'flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums',
                themeStyle.muted,
              )}
            >
              <span className='rounded-full border border-current/15 px-2 py-0.5 font-medium'>
                第 {chapter.index} / {detail.chapterCount} 章
              </span>
              {chapter.chapter.wordCount > 0 ? (
                <>
                  <span>{formatWords(chapter.chapter.wordCount)} 字</span>
                  <span>·</span>
                  <span>预计 {readMinutes} 分钟</span>
                </>
              ) : null}
              {imageCount > 0 ? (
                <>
                  {chapter.chapter.wordCount > 0 ? <span>·</span> : null}
                  <span>{imageCount} 张插图</span>
                </>
              ) : null}
            </div>
            <h1
              className={cn(
                'text-2xl leading-snug font-bold tracking-tight sm:text-[1.75rem]',
                prefs.fontFamily === 'serif' && 'font-serif',
              )}
            >
              {chapter.chapter.title}
            </h1>
          </header>

          {/* 正文排版区：清洗段落 + 首行缩进 + 行距/段距精确控制 */}
          <article
            ref={articleRef}
            className={cn(
              'mt-8 min-h-[55vh] text-justify tracking-[0.025em] break-words transition-all duration-200',
              prefs.fontFamily === 'serif' ? 'font-serif' : 'font-sans',
              PARAGRAPH_GAP_MAP[prefs.paragraphSpacing].className,
              themeStyle.article,
            )}
            style={{
              fontSize,
              lineHeight: LINE_HEIGHT_MAP[prefs.lineHeight].value,
            }}
          >
            {blocks.length > 0 ? (
              blocks.map((block, idx) =>
                block.kind === 'image' ? (
                  <figure
                    key={`${chapter.chapter.id}-${idx}`}
                    data-block-index={idx}
                    className='my-6 flex flex-col items-center gap-2'
                  >
                    <button
                      type='button'
                      aria-label={block.alt ? `查看大图：${block.alt}` : '查看插图大图'}
                      onClick={() => setZoomImage({ src: block.src, alt: block.alt })}
                      className='group relative block max-w-full cursor-zoom-in overflow-hidden rounded-xl focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none'
                    >
                      <img
                        src={block.src}
                        alt={block.alt || '插图'}
                        loading='lazy'
                        decoding='async'
                        className='max-h-[78vh] w-auto max-w-full rounded-xl border border-current/10 object-contain shadow-sm transition-transform duration-200 group-hover:scale-[1.01]'
                      />
                    </button>
                    {block.alt ? (
                      <figcaption
                        className={cn('text-center text-xs leading-relaxed', themeStyle.muted)}
                      >
                        {block.alt}
                      </figcaption>
                    ) : null}
                  </figure>
                ) : block.kind === 'code' ? (
                  <div key={`${chapter.chapter.id}-${idx}`} data-block-index={idx}>
                    <ReaderCodeBlock
                      code={block.code}
                      language={block.language}
                      dark={themeStyle.isDark}
                    />
                  </div>
                ) : (
                  <p
                    key={`${chapter.chapter.id}-${idx}`}
                    data-block-index={idx}
                    className={cn(prefs.firstLineIndent && 'indent-[2em]')}
                  >
                    {block.text}
                  </p>
                ),
              )
            ) : (
              <p className={cn('py-12 text-center text-sm', themeStyle.muted)}>
                这一章还没有内容。
              </p>
            )}
          </article>

          {/* 章节结束分隔装饰 */}
          <div className={cn('mt-14 flex items-center gap-4 text-xs', themeStyle.muted)}>
            <div className='h-px flex-1 bg-current opacity-15' />
            <span className='tracking-widest opacity-80'>
              {chapter.nextId ? '本章完' : '全书完'}
            </span>
            <div className='h-px flex-1 bg-current opacity-15' />
          </div>

          {/* 底部章节导航卡片：直接展示上下章真实标题 */}
          <nav aria-label='章节导航' className='mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2'>
            {prevChapter ? (
              <Link
                to='/books/$bookId/read/$chapterId'
                params={{ bookId: detail.id, chapterId: prevChapter.id }}
                replace
                onClick={handleChapterNavClick}
                className={cn(
                  'group flex items-center gap-3 rounded-xl border p-4 transition-all duration-200',
                  themeStyle.card,
                )}
              >
                <ChevronLeft className='size-4 shrink-0 opacity-60 transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:opacity-100' />
                <div className='min-w-0 flex-1'>
                  <span className={cn('block text-[11px]', themeStyle.muted)}>
                    上一章 · 第 {prevChapter.index} 章
                  </span>
                  <span className='mt-0.5 block truncate text-sm font-medium'>
                    {prevChapter.title}
                  </span>
                </div>
              </Link>
            ) : (
              <div
                className={cn(
                  'flex items-center justify-center rounded-xl border border-dashed p-4 text-xs opacity-50',
                  themeStyle.card,
                )}
              >
                已经是第一章了
              </div>
            )}

            {nextChapter ? (
              <Link
                to='/books/$bookId/read/$chapterId'
                params={{ bookId: detail.id, chapterId: nextChapter.id }}
                replace
                onClick={handleChapterNavClick}
                className={cn(
                  'group flex items-center justify-between gap-3 rounded-xl border p-4 text-right transition-all duration-200',
                  themeStyle.card,
                )}
              >
                <div className='min-w-0 flex-1'>
                  <span className={cn('block text-[11px]', themeStyle.muted)}>
                    下一章 · 第 {nextChapter.index} 章
                  </span>
                  <span className='mt-0.5 block truncate text-sm font-medium'>
                    {nextChapter.title}
                  </span>
                </div>
                <ChevronRight className='size-4 shrink-0 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-100' />
              </Link>
            ) : (
              <Link
                to='/books/$bookId'
                params={{ bookId: detail.id }}
                className={cn(
                  'group flex items-center justify-center gap-2 rounded-xl border p-4 text-sm font-medium transition-all duration-200',
                  themeStyle.card,
                )}
              >
                <BookOpen className='size-4 text-brand' />
                <span>已读到最新章节 · 返回图书详情</span>
              </Link>
            )}
          </nav>

          {/* 桌面端快捷键微提示 */}
          <p
            className={cn(
              'mt-6 hidden text-center text-[11px] opacity-75 md:block',
              themeStyle.muted,
            )}
          >
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>←</kbd>{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>→</kbd> 翻章 ·{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>J</kbd>{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>K</kbd> 翻屏 ·{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>M</kbd> 目录 ·{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>B</kbd> 书签 ·{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>[</kbd>{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>]</kbd> 字号 ·{' '}
            <kbd className='rounded border border-current/20 px-1 py-0.5 font-mono'>F</kbd> 全屏
          </p>
        </main>
      </div>

      {/* 桌面端右侧悬浮工具栏（微信读书式极简竖排胶囊） */}
      <aside
        aria-label='阅读快捷工具栏'
        className='fixed right-5 bottom-8 z-20 hidden flex-col items-center gap-2 md:flex'
      >
        <div
          className={cn(
            'flex flex-col items-center gap-1 rounded-2xl border p-1.5 backdrop-blur-xl transition-colors duration-300',
            themeStyle.dock,
          )}
        >
          <DockButton
            label='目录 (M)'
            onClick={() => {
              setTocTab('toc')
              setTocOpen(true)
            }}
          >
            <List className='size-4' />
          </DockButton>
          <DockButton label='排版与主题' onClick={() => setSettingsOpen(true)}>
            <SlidersHorizontal className='size-4' />
          </DockButton>
          <DockButton
            label={currentChapterBookmark ? '移除书签 (B)' : '加入书签 (B)'}
            active={Boolean(currentChapterBookmark)}
            onClick={toggleBookmark}
          >
            {currentChapterBookmark ? (
              <BookmarkCheck className='size-4' />
            ) : (
              <Bookmark className='size-4' />
            )}
          </DockButton>
          <DockButton
            label={themeStyle.isDark ? '切换护眼浅色' : '切换深邃夜色'}
            onClick={toggleDayNight}
          >
            {themeStyle.isDark ? <Sun className='size-4' /> : <Moon className='size-4' />}
          </DockButton>
          <DockButton
            label={isFullscreen ? '退出全屏 (F)' : '全屏沉浸 (F)'}
            onClick={toggleFullscreen}
          >
            {isFullscreen ? <Minimize2 className='size-4' /> : <Maximize2 className='size-4' />}
          </DockButton>
          <Link
            to='/books/$bookId/chapters/$chapterId'
            params={{ bookId: detail.id, chapterId: chapter.chapter.id }}
            aria-label='编辑本章'
            title='编辑本章内容'
            className='flex size-9 items-center justify-center rounded-xl transition-colors hover:bg-current/10'
          >
            <Pencil className='size-4' />
          </Link>
        </div>

        {/* 回到顶部 */}
        <button
          type='button'
          aria-label='回到顶部'
          title='回到顶部'
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className={cn(
            'flex size-10 items-center justify-center rounded-2xl border backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5',
            themeStyle.dock,
            showBackTop
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-2 opacity-0',
          )}
        >
          <ArrowUp className='size-4' />
        </button>
      </aside>

      {/* 移动端底部悬浮阅读条（轻点正文可随时呼出/收起） */}
      <div
        className={cn(
          'fixed inset-x-4 bottom-4 z-30 flex items-center justify-between gap-1 rounded-2xl border px-2 py-1.5 backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:hidden',
          themeStyle.dock,
          chromeVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-20 opacity-0',
        )}
      >
        {chapter.prevId ? (
          <Link
            to='/books/$bookId/read/$chapterId'
            params={{ bookId: detail.id, chapterId: chapter.prevId }}
            replace
            onClick={handleChapterNavClick}
            aria-label='上一章'
            className='flex size-9 items-center justify-center rounded-xl hover:bg-current/10'
          >
            <ChevronLeft className='size-4' />
          </Link>
        ) : (
          <span className='flex size-9 items-center justify-center opacity-30'>
            <ChevronLeft className='size-4' />
          </span>
        )}

        <button
          type='button'
          onClick={() => {
            setTocTab('toc')
            setTocOpen(true)
          }}
          className='flex flex-1 flex-col items-center justify-center rounded-xl py-1 hover:bg-current/10'
        >
          <span className='text-xs font-medium tabular-nums'>
            {chapter.index} / {detail.chapterCount}
          </span>
          <span className={cn('text-[10px] tabular-nums', themeStyle.muted)}>
            本章 {chapterPercent}%
          </span>
        </button>

        <button
          type='button'
          aria-label='排版设置'
          onClick={() => setSettingsOpen(true)}
          className='flex size-9 items-center justify-center rounded-xl hover:bg-current/10'
        >
          <SlidersHorizontal className='size-4' />
        </button>

        <button
          type='button'
          aria-label={currentChapterBookmark ? '移除书签' : '加入书签'}
          onClick={toggleBookmark}
          className={cn(
            'flex size-9 items-center justify-center rounded-xl hover:bg-current/10',
            currentChapterBookmark && 'text-brand',
          )}
        >
          {currentChapterBookmark ? (
            <BookmarkCheck className='size-4' />
          ) : (
            <Bookmark className='size-4' />
          )}
        </button>

        {chapter.nextId ? (
          <Link
            to='/books/$bookId/read/$chapterId'
            params={{ bookId: detail.id, chapterId: chapter.nextId }}
            replace
            onClick={handleChapterNavClick}
            aria-label='下一章'
            className='flex size-9 items-center justify-center rounded-xl hover:bg-current/10'
          >
            <ChevronRight className='size-4' />
          </Link>
        ) : (
          <span className='flex size-9 items-center justify-center opacity-30'>
            <ChevronRight className='size-4' />
          </span>
        )}
      </div>

      {/* 排版与主题设置面板 */}
      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent side='right' className={cn('w-80 sm:max-w-80', themeScope)}>
          <SheetHeader>
            <SheetTitle>阅读排版</SheetTitle>
            <SheetDescription>个性化设置会自动保存在当前设备。</SheetDescription>
          </SheetHeader>

          <div className='flex flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6'>
            {/* 5 套护眼主题 */}
            <div className='space-y-2.5'>
              <span className='text-xs font-medium text-muted-foreground'>背景主题</span>
              <div className='grid grid-cols-2 gap-2'>
                {(Object.keys(THEME_CONFIG) as ReaderTheme[]).map((key) => {
                  const active = prefs.theme === key
                  const item = THEME_CONFIG[key]
                  return (
                    <button
                      key={key}
                      type='button'
                      onClick={() => updatePrefs({ theme: key })}
                      className={cn(
                        'flex items-center gap-2 rounded-xl border p-2 text-left text-xs font-medium transition-all',
                        active
                          ? 'border-brand bg-brand/12 text-foreground ring-1 ring-brand/40'
                          : 'border-border/70 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
                      )}
                    >
                      <span
                        className={cn('size-5 shrink-0 rounded-full border shadow-xs', item.swatch)}
                      />
                      <span className='truncate'>{item.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 字号调节（滑块 + 步进按钮） */}
            <div className='space-y-2.5'>
              <div className='flex items-center justify-between text-xs'>
                <span className='font-medium text-muted-foreground'>字号大小</span>
                <span className='font-mono text-foreground tabular-nums'>{fontSize}px</span>
              </div>
              <div className='flex items-center gap-2'>
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label='减小字号'
                  disabled={fontSize <= MIN_FONT}
                  onClick={() => changeFont(-1)}
                >
                  <Minus />
                </Button>
                <input
                  type='range'
                  min={MIN_FONT}
                  max={MAX_FONT}
                  step={1}
                  value={fontSize}
                  aria-label='字号大小滑块'
                  onChange={(event) => setFontDirect(Number(event.target.value))}
                  className='h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-brand'
                />
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label='增大字号'
                  disabled={fontSize >= MAX_FONT}
                  onClick={() => changeFont(1)}
                >
                  <Plus />
                </Button>
              </div>
            </div>

            {/* 正文字体 */}
            <div className='space-y-2'>
              <span className='text-xs font-medium text-muted-foreground'>正文字体</span>
              <div className='grid grid-cols-2 gap-1.5 rounded-xl border border-border/70 bg-muted/40 p-1'>
                {(
                  [
                    { value: 'serif', label: '衬线宋体', previewClass: 'font-serif' },
                    { value: 'sans', label: '现代黑体', previewClass: 'font-sans' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type='button'
                    onClick={() => updatePrefs({ fontFamily: item.value })}
                    className={cn(
                      'rounded-lg py-1.5 text-xs font-medium transition-all',
                      item.previewClass,
                      prefs.fontFamily === item.value
                        ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 行间距 */}
            <div className='space-y-2'>
              <span className='text-xs font-medium text-muted-foreground'>行间距</span>
              <div className='grid grid-cols-3 gap-1.5 rounded-xl border border-border/70 bg-muted/40 p-1'>
                {(Object.keys(LINE_HEIGHT_MAP) as SpacingOption[]).map((key) => (
                  <button
                    key={key}
                    type='button'
                    onClick={() => updatePrefs({ lineHeight: key })}
                    className={cn(
                      'rounded-lg py-1.5 text-xs font-medium transition-all',
                      prefs.lineHeight === key
                        ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {LINE_HEIGHT_MAP[key].label}
                  </button>
                ))}
              </div>
            </div>

            {/* 段落间距 */}
            <div className='space-y-2'>
              <span className='text-xs font-medium text-muted-foreground'>段落间距</span>
              <div className='grid grid-cols-3 gap-1.5 rounded-xl border border-border/70 bg-muted/40 p-1'>
                {(Object.keys(PARAGRAPH_GAP_MAP) as SpacingOption[]).map((key) => (
                  <button
                    key={key}
                    type='button'
                    onClick={() => updatePrefs({ paragraphSpacing: key })}
                    className={cn(
                      'rounded-lg py-1.5 text-xs font-medium transition-all',
                      prefs.paragraphSpacing === key
                        ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {PARAGRAPH_GAP_MAP[key].label}
                  </button>
                ))}
              </div>
            </div>

            {/* 阅读版心 */}
            <div className='space-y-2'>
              <span className='text-xs font-medium text-muted-foreground'>阅读版心</span>
              <div className='grid grid-cols-3 gap-1.5 rounded-xl border border-border/70 bg-muted/40 p-1'>
                {(Object.keys(WIDTH_MAP) as WidthOption[]).map((key) => (
                  <button
                    key={key}
                    type='button'
                    onClick={() => updatePrefs({ width: key })}
                    className={cn(
                      'rounded-lg py-1.5 text-xs font-medium transition-all',
                      prefs.width === key
                        ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {WIDTH_MAP[key].label}
                  </button>
                ))}
              </div>
            </div>

            {/* 排版细节开关 */}
            <div className='space-y-3 rounded-xl border border-border/70 bg-muted/25 p-3'>
              <div className='flex items-center justify-between gap-2'>
                <div>
                  <p className='text-xs font-medium text-foreground'>段首缩进</p>
                  <p className='text-[11px] text-muted-foreground'>中文图书常用的首行缩进两字</p>
                </div>
                <Switch
                  checked={prefs.firstLineIndent}
                  onCheckedChange={(checked) => updatePrefs({ firstLineIndent: Boolean(checked) })}
                  aria-label='段首缩进'
                />
              </div>
              <Separator className='opacity-60' />
              <div className='flex items-center justify-between gap-2'>
                <div>
                  <p className='text-xs font-medium text-foreground'>纸张书页容器</p>
                  <p className='text-[11px] text-muted-foreground'>宽屏下呈现聚焦书页质感</p>
                </div>
                <Switch
                  checked={prefs.paperMode}
                  onCheckedChange={(checked) => updatePrefs({ paperMode: Boolean(checked) })}
                  aria-label='纸张书页容器'
                />
              </div>
            </div>

            <div className='mt-auto pt-1'>
              <Button variant='outline' size='sm' className='w-full' onClick={resetReaderSettings}>
                <RotateCcw />
                恢复默认排版
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* 目录与书签抽屉 */}
      <Sheet open={tocOpen} onOpenChange={setTocOpen}>
        <SheetContent side='right' className={cn('w-80 gap-0 sm:max-w-96', themeScope)}>
          <SheetHeader className='space-y-3 pb-3'>
            <div>
              <SheetTitle className='truncate pr-6'>{detail.name}</SheetTitle>
              <SheetDescription>
                {detail.chapterCount} 章 · {formatWords(detail.wordCount)} 字 · 已读{' '}
                {overallPercent}%
              </SheetDescription>
            </div>

            {/* 目录 / 书签 标签切换 */}
            <div className='grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-muted/40 p-1'>
              <button
                type='button'
                onClick={() => setTocTab('toc')}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all',
                  tocTab === 'toc'
                    ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <List className='size-3.5' />
                目录
              </button>
              <button
                type='button'
                onClick={() => setTocTab('bookmarks')}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all',
                  tocTab === 'bookmarks'
                    ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Bookmark className='size-3.5' />
                书签
                {bookmarks.length > 0 ? (
                  <span className='rounded-full bg-brand/15 px-1.5 text-[10px] text-brand tabular-nums'>
                    {bookmarks.length}
                  </span>
                ) : null}
              </button>
            </div>

            {tocTab === 'toc' ? (
              <div className='flex items-center gap-1.5'>
                <div className='relative flex-1'>
                  <Search className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground' />
                  <Input
                    type='search'
                    value={tocQuery}
                    onChange={(event) => setTocQuery(event.target.value)}
                    placeholder='搜索章节名或序号…'
                    aria-label='搜索目录章节'
                    className='h-8 rounded-lg pr-7 pl-8 text-xs'
                  />
                  {tocQuery ? (
                    <button
                      type='button'
                      aria-label='清空目录搜索'
                      onClick={() => setTocQuery('')}
                      className='absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground'
                    >
                      <X className='size-3.5' />
                    </button>
                  ) : null}
                </div>
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label={tocReversed ? '切换为正序' : '切换为倒序'}
                  title={tocReversed ? '当前倒序，点击切回正序' : '切换为倒序'}
                  onClick={() => setTocReversed((v) => !v)}
                  className={cn(tocReversed && 'border-brand/40 text-brand')}
                >
                  <ArrowDownUp />
                </Button>
              </div>
            ) : null}
          </SheetHeader>

          {tocTab === 'toc' ? (
            <nav className='min-h-0 flex-1 space-y-4 overflow-y-auto px-2 pb-6'>
              {filteredLoose.length > 0 ? (
                <ChapterList
                  bookId={detail.id}
                  chapters={filteredLoose}
                  currentId={chapter.chapter.id}
                  activeRef={activeTocItemRef}
                  onPick={() => {
                    pendingScrollRatioRef.current = 0
                    setTocOpen(false)
                  }}
                />
              ) : null}
              {filteredVolumes.map((volume) => (
                <div key={volume.id}>
                  <h4 className='sticky top-0 z-10 bg-popover/95 px-3 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur'>
                    {volume.name}
                  </h4>
                  <ChapterList
                    bookId={detail.id}
                    chapters={volume.chapters}
                    currentId={chapter.chapter.id}
                    activeRef={activeTocItemRef}
                    onPick={() => {
                      pendingScrollRatioRef.current = 0
                      setTocOpen(false)
                    }}
                  />
                </div>
              ))}
              {normalizedTocQuery && filteredLoose.length === 0 && filteredVolumes.length === 0 ? (
                <p className='px-3 py-10 text-center text-xs text-muted-foreground'>
                  没有找到匹配的章节
                </p>
              ) : null}
            </nav>
          ) : (
            <div className='min-h-0 flex-1 overflow-y-auto px-3 pb-6'>
              {bookmarks.length === 0 ? (
                <div className='flex flex-col items-center justify-center py-14 text-center'>
                  <Bookmark className='size-8 text-muted-foreground/40' />
                  <p className='mt-3 text-sm font-medium'>还没有书签</p>
                  <p className='mt-1 text-xs text-muted-foreground'>
                    阅读时点击书签图标或按 B 键，即可记录精确阅读位置。
                  </p>
                  <Button
                    size='xs'
                    variant='outline'
                    className='mt-4'
                    onClick={() => {
                      toggleBookmark()
                    }}
                  >
                    <Bookmark />
                    收藏当前位置
                  </Button>
                </div>
              ) : (
                <ul className='space-y-2'>
                  {bookmarks.map((item) => (
                    <li
                      key={item.id}
                      className='group relative rounded-xl border border-border/70 bg-card/60 p-3 transition-colors hover:border-brand/40 hover:bg-card'
                    >
                      <button
                        type='button'
                        onClick={() => jumpToBookmark(item)}
                        className='block w-full pr-7 text-left'
                      >
                        <div className='flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums'>
                          <span>第 {item.chapterIndex} 章</span>
                          <span>·</span>
                          <span className='text-brand'>
                            进度 {Math.round(item.scrollRatio * 100)}%
                          </span>
                        </div>
                        <p className='mt-0.5 truncate text-sm font-medium text-foreground'>
                          {item.chapterTitle}
                        </p>
                        {item.excerpt ? (
                          <p className='mt-1 line-clamp-2 text-xs text-muted-foreground'>
                            {item.excerpt}
                          </p>
                        ) : null}
                      </button>
                      <Button
                        variant='ghost'
                        size='icon-xs'
                        aria-label='删除书签'
                        onClick={() => removeBookmark(item.id)}
                        className='absolute top-2.5 right-2 text-muted-foreground opacity-60 group-hover:opacity-100 hover:text-destructive'
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* 插图全屏放大预览 */}
      {zoomImage ? (
        <dialog
          open
          aria-modal='true'
          aria-label={zoomImage.alt || '插图预览'}
          className='fixed inset-0 z-50 m-0 flex h-full w-full max-w-none items-center justify-center border-0 bg-black/88 p-4 backdrop-blur-sm sm:p-8'
        >
          <button
            type='button'
            aria-label='关闭插图预览'
            onClick={() => setZoomImage(null)}
            className='fixed inset-0 cursor-zoom-out'
          />
          <figure className='relative z-10 flex max-h-full max-w-full flex-col items-center gap-3'>
            <img
              src={zoomImage.src}
              alt={zoomImage.alt || '插图'}
              className='max-h-[86vh] max-w-[92vw] rounded-xl object-contain shadow-2xl'
            />
            {zoomImage.alt ? (
              <figcaption className='max-w-xl text-center text-xs text-white/80'>
                {zoomImage.alt}
              </figcaption>
            ) : null}
          </figure>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label='关闭预览'
            onClick={() => setZoomImage(null)}
            className='fixed top-4 right-4 z-20 rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white'
          >
            <X />
          </Button>
        </dialog>
      ) : null}
    </div>
  )
}

function DockButton({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type='button'
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'flex size-9 items-center justify-center rounded-xl transition-all duration-150 hover:bg-current/10 active:scale-95',
        active && 'bg-brand/15 text-brand hover:bg-brand/20',
      )}
    >
      {children}
    </button>
  )
}

function ChapterList({
  bookId,
  chapters,
  currentId,
  activeRef,
  onPick,
}: {
  bookId: string
  chapters: ChapterSummary[]
  currentId: string
  activeRef: React.RefObject<HTMLAnchorElement | null>
  onPick: () => void
}) {
  return (
    <ul className='space-y-0.5'>
      {chapters.map((item) => {
        const isCurrent = item.id === currentId
        return (
          <li key={item.id}>
            <Link
              ref={isCurrent ? activeRef : undefined}
              to='/books/$bookId/read/$chapterId'
              params={{ bookId, chapterId: item.id }}
              replace
              onClick={onPick}
              aria-current={isCurrent ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted',
                isCurrent && 'bg-brand/15 font-medium text-brand ring-1 ring-brand/25',
              )}
            >
              <span
                className={cn(
                  'w-7 shrink-0 text-right font-mono text-xs tabular-nums',
                  isCurrent ? 'text-brand' : 'text-muted-foreground',
                )}
              >
                {item.index}
              </span>
              <span className='min-w-0 flex-1 truncate'>{item.title}</span>
              <span className='shrink-0 text-[10px] text-muted-foreground/70 tabular-nums'>
                {formatWords(item.wordCount)}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
