import { useRouter } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Check,
  Compass,
  Copy,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'

import { PageHeader } from '~/components/app-shell'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Switch } from '~/components/ui/switch'
import { toast } from '~/components/ui/toast'
import { deleteLink, type NavCategory, type NavLinkItem } from '~/lib/nav'
import { cn } from '~/lib/utils'

import { AddDrawer } from './add-drawer'

const MONOGRAM_GRADIENTS = [
  'from-indigo-500/25 to-violet-500/25 text-indigo-300 ring-indigo-500/25',
  'from-sky-500/25 to-cyan-500/25 text-sky-300 ring-sky-500/25',
  'from-emerald-500/25 to-teal-500/25 text-emerald-300 ring-emerald-500/25',
  'from-amber-500/25 to-orange-500/25 text-amber-300 ring-amber-500/25',
  'from-rose-500/25 to-pink-500/25 text-rose-300 ring-rose-500/25',
  'from-purple-500/25 to-fuchsia-500/25 text-purple-300 ring-purple-500/25',
] as const

function hashIndex(text: string, mod: number) {
  let hash = 0
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % mod
}

function countLinks(cat: NavCategory) {
  return cat.subcategories.reduce((total, sub) => total + sub.links.length, 0)
}

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function NavBoard({ board, activeCat }: { board: NavCategory[]; activeCat?: string }) {
  const router = useRouter()
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editingLink, setEditingLink] = useState<NavLinkItem | null>(null)
  const [deletingLink, setDeletingLink] = useState<NavLinkItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const activeId = activeCat && board.some((cat) => cat.id === activeCat) ? activeCat : 'all'
  const normalizedQuery = query.trim().toLowerCase()

  // 支持 `/` 或 `⌘K` 快速聚焦搜索，`Esc` 清空搜索
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target
      const inField =
        target instanceof HTMLElement &&
        Boolean(target.closest('input, textarea, select, [contenteditable]'))

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (!inField && event.key === '/') {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        if (query) {
          setQuery('')
        } else {
          searchRef.current?.blur()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [query])

  const scoped = useMemo(
    () => (activeId === 'all' ? board : board.filter((cat) => cat.id === activeId)),
    [activeId, board],
  )

  const visible = useMemo(() => {
    if (!normalizedQuery) {
      return scoped
    }
    return scoped
      .map((cat) => {
        const catMatches = cat.name.toLowerCase().includes(normalizedQuery)
        const subcategories = cat.subcategories
          .map((sub) => {
            const subMatches = catMatches || sub.name.toLowerCase().includes(normalizedQuery)
            const links = subMatches
              ? sub.links
              : sub.links.filter(
                  (link) =>
                    link.title.toLowerCase().includes(normalizedQuery) ||
                    link.url.toLowerCase().includes(normalizedQuery) ||
                    (link.description?.toLowerCase().includes(normalizedQuery) ?? false),
                )
            return { ...sub, links }
          })
          .filter((sub) => sub.links.length > 0)
        return { ...cat, subcategories }
      })
      .filter((cat) => cat.subcategories.length > 0)
  }, [scoped, normalizedQuery])

  const activeName =
    activeId === 'all' ? '全部站点' : (board.find((cat) => cat.id === activeId)?.name ?? '全部站点')
  const totalScopedCount = scoped.reduce((total, cat) => total + countLinks(cat), 0)
  const visibleCount = visible.reduce((total, cat) => total + countLinks(cat), 0)

  function openCreate() {
    setEditingLink(null)
    setSheetOpen(true)
  }

  function openEdit(link: NavLinkItem) {
    setEditingLink(link)
    setSheetOpen(true)
  }

  async function confirmDelete() {
    if (!deletingLink) {
      return
    }
    const targetTitle = deletingLink.title
    setDeleting(true)
    try {
      await deleteLink({ data: { id: deletingLink.id } })
      setDeletingLink(null)
      toast.add({
        title: '站点已删除',
        description: `已移除「${targetTitle}」`,
        type: 'success',
      })
      await router.invalidate()
    } catch (caught) {
      toast.add({
        title: '删除失败',
        description: caught instanceof Error ? caught.message : '请稍后重试',
        type: 'error',
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        title={activeName}
        description={
          normalizedQuery
            ? `${visibleCount} / ${totalScopedCount} 个匹配`
            : `${visibleCount} 个站点`
        }
        actions={
          <div className='flex items-center gap-2.5'>
            <div
              className={cn(
                'flex items-center gap-2 rounded-lg border px-2.5 py-1 transition-colors',
                editing
                  ? 'border-brand/40 bg-brand/10 text-foreground'
                  : 'border-border/60 bg-muted/30 text-muted-foreground',
              )}
            >
              <Switch
                id='edit-mode'
                checked={editing}
                onCheckedChange={(checked) => setEditing(Boolean(checked))}
              />
              <Label htmlFor='edit-mode' className='cursor-pointer text-xs font-medium'>
                编辑
              </Label>
            </div>
            <Button
              size='sm'
              onClick={openCreate}
              className='bg-brand text-brand-foreground shadow-sm shadow-brand/25 hover:bg-brand/90'
            >
              <Plus />
              新增
            </Button>
          </div>
        }
      />

      <div className='mx-auto w-full max-w-6xl flex-1 space-y-8 p-4 md:p-6'>
        {/* 快捷搜索栏 + 编辑模式提示 */}
        {board.length > 0 ? (
          <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
            <div className='relative w-full sm:max-w-md'>
              <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                ref={searchRef}
                type='search'
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder='搜索站点名称、域名或备注…'
                aria-label='搜索导航站点'
                className='h-9 rounded-xl border-border/70 bg-card/70 pr-16 pl-9 text-sm shadow-xs backdrop-blur transition-colors focus-visible:border-brand/60 focus-visible:bg-card'
              />
              {query ? (
                <button
                  type='button'
                  aria-label='清空搜索'
                  onClick={() => setQuery('')}
                  className='absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
                >
                  <X className='size-3.5' />
                </button>
              ) : (
                <kbd className='pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 items-center gap-0.5 rounded-md border border-border/70 bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-flex'>
                  ⌘K
                </kbd>
              )}
            </div>

            {editing ? (
              <div className='animate-fade flex items-center gap-2 rounded-lg border border-brand/30 bg-brand/10 px-3 py-1.5 text-xs text-foreground'>
                <Sparkles className='size-3.5 text-brand' />
                <span>编辑模式已开启：可快速修改或删除任意站点</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {board.length === 0 ? <EmptyState onAdd={openCreate} /> : null}

        {board.length > 0 && visible.length === 0 && normalizedQuery ? (
          <div className='animate-enter flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/70 bg-card/40 py-16 text-center'>
            <div className='flex size-12 items-center justify-center rounded-2xl bg-muted/80 text-muted-foreground'>
              <Search className='size-5' />
            </div>
            <p className='mt-3 text-sm font-medium'>没有找到与「{query.trim()}」匹配的站点</p>
            <p className='mt-1 text-xs text-muted-foreground'>
              试试换个关键词，或者直接新增这个站点。
            </p>
            <div className='mt-4 flex items-center gap-2'>
              <Button size='sm' variant='outline' onClick={() => setQuery('')}>
                清空搜索
              </Button>
              <Button size='sm' onClick={openCreate}>
                <Plus />
                新增站点
              </Button>
            </div>
          </div>
        ) : null}

        <div key={`${activeId}:${normalizedQuery}`} className='space-y-10'>
          {visible.map((cat, catIndex) => (
            <section
              key={cat.id}
              style={{ '--stagger': Math.min(catIndex, 6) } as CSSProperties}
              className='animate-enter space-y-5'
            >
              {activeId === 'all' ? (
                <div className='flex items-center gap-2.5'>
                  <div className='flex size-6 items-center justify-center rounded-lg bg-brand/12 text-brand ring-1 ring-brand/20'>
                    <FolderOpen className='size-3.5' />
                  </div>
                  <h2 className='text-base font-semibold tracking-tight'>{cat.name}</h2>
                  <Badge variant='secondary' className='px-2 text-[11px] tabular-nums'>
                    {countLinks(cat)}
                  </Badge>
                </div>
              ) : null}

              {cat.subcategories.length === 0 ? (
                <p className='rounded-xl border border-dashed border-border/60 px-4 py-6 text-sm text-muted-foreground'>
                  这个分类还没有小分类。
                </p>
              ) : null}

              {cat.subcategories.map((sub) => (
                <div key={sub.id} className='space-y-3'>
                  <div className='flex items-center gap-3'>
                    <h3 className='text-xs font-medium tracking-wide text-muted-foreground uppercase'>
                      {sub.name}
                    </h3>
                    <div className='h-px flex-1 bg-gradient-to-r from-border/80 to-transparent' />
                  </div>
                  {sub.links.length === 0 ? (
                    <p className='text-sm text-muted-foreground'>还没有站点。</p>
                  ) : (
                    <div className='grid grid-cols-[repeat(auto-fill,minmax(235px,1fr))] gap-3'>
                      {sub.links.map((link, linkIndex) => (
                        <LinkCard
                          key={link.id}
                          link={link}
                          index={linkIndex}
                          editing={editing}
                          onEdit={() => openEdit(link)}
                          onDelete={() => setDeletingLink(link)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>

      <AddDrawer
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open)
          if (!open) {
            setEditingLink(null)
          }
        }}
        board={board}
        editingLink={editingLink}
      />

      <AlertDialog
        open={deletingLink != null}
        onOpenChange={(open) => !open && setDeletingLink(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除站点</AlertDialogTitle>
            <AlertDialogDescription>
              确定删除「{deletingLink?.title}」？此操作无法撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant='destructive' onClick={confirmDelete} disabled={deleting}>
              {deleting ? '删除中…' : '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function SiteFavicon({ host, title }: { host: string; title: string }) {
  const [failed, setFailed] = useState(false)
  const initial = (title.trim() || host).charAt(0).toUpperCase()
  const gradient = MONOGRAM_GRADIENTS[hashIndex(host || title, MONOGRAM_GRADIENTS.length)]

  if (failed || !host) {
    return (
      <div
        aria-hidden='true'
        className={cn(
          'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-semibold ring-1 transition-transform duration-200 group-hover:scale-105',
          gradient,
        )}
      >
        {initial}
      </div>
    )
  }

  return (
    <div className='mt-0.5 flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/80 p-1.5 ring-1 ring-white/8 transition-transform duration-200 group-hover:scale-105'>
      <img
        src={`https://www.google.com/s2/favicons?domain=${host}&sz=64`}
        alt=''
        width={24}
        height={24}
        loading='lazy'
        decoding='async'
        onError={() => setFailed(true)}
        className='size-6 rounded-sm object-contain'
      />
    </div>
  )
}

function LinkCard({
  link,
  index,
  editing,
  onEdit,
  onDelete,
}: {
  link: NavLinkItem
  index: number
  editing: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const host = hostname(link.url)
  const [copied, setCopied] = useState(false)

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(true)
      toast.add({
        title: '已复制链接',
        description: host,
        type: 'success',
      })
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.add({ title: '复制失败', type: 'error' })
    }
  }

  return (
    <div
      style={{ '--stagger': Math.min(index, 14) } as CSSProperties}
      className='animate-enter group relative'
    >
      <a
        href={link.url}
        target='_blank'
        rel='noreferrer'
        className={cn(
          'card-surface card-interactive flex h-full items-start gap-3 rounded-xl border p-3.5',
          editing
            ? 'border-dashed border-brand/40 bg-brand/[0.03]'
            : 'border-border/70 hover:border-brand/40',
        )}
      >
        <SiteFavicon host={host} title={link.title} />
        <div className='min-w-0 flex-1 pr-5'>
          <div className='flex items-center gap-1'>
            <span className='truncate text-sm font-medium text-foreground transition-colors group-hover:text-brand'>
              {link.title}
            </span>
            <ArrowUpRight className='size-3.5 shrink-0 text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand group-hover:opacity-100' />
          </div>
          <p className='truncate font-mono text-[11px] text-muted-foreground/80'>{host}</p>
          {link.description ? (
            <p className='mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground'>
              {link.description}
            </p>
          ) : null}
        </div>
      </a>

      {editing ? (
        <div className='absolute top-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-border/80 bg-background/90 p-0.5 shadow-md backdrop-blur transition-opacity md:opacity-90 md:group-hover:opacity-100'>
          <Button
            type='button'
            size='icon-xs'
            variant='ghost'
            aria-label='编辑站点'
            title='编辑'
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onEdit()
            }}
          >
            <Pencil />
          </Button>
          <Button
            type='button'
            size='icon-xs'
            variant='ghost'
            aria-label='删除站点'
            title='删除'
            className='text-destructive hover:bg-destructive/15 hover:text-destructive'
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onDelete()
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ) : (
        <Button
          type='button'
          size='icon-xs'
          variant='ghost'
          aria-label='复制链接'
          title='复制链接'
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void copyUrl()
          }}
          className='absolute top-2.5 right-2.5 bg-background/70 text-muted-foreground opacity-0 backdrop-blur transition-all duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-muted hover:text-foreground'
        >
          {copied ? <Check className='text-emerald-400' /> : <Copy />}
        </Button>
      )}
    </div>
  )
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className='animate-enter bg-dot-grid flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/40 py-20 text-center'>
      <div className='flex size-14 items-center justify-center rounded-2xl bg-brand/15 text-brand ring-1 ring-brand/25'>
        <Compass className='size-7' />
      </div>
      <p className='mt-4 text-base font-semibold'>还没有导航</p>
      <p className='mt-1 max-w-xs text-sm text-muted-foreground'>
        从创建一个分类或常用站点开始，打造你的专属个人导航页。
      </p>
      <Button
        className='mt-5 bg-brand text-brand-foreground shadow-md shadow-brand/25 hover:bg-brand/90'
        size='sm'
        onClick={onAdd}
      >
        <Plus />
        新增第一个站点
      </Button>
    </div>
  )
}
