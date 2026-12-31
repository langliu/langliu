import { Link, useLoaderData, useRouter, useSearch } from '@tanstack/react-router'
import {
  BookOpen,
  Check,
  CircleArrowRight,
  CircleCheck,
  Ellipsis,
  LibraryBig,
  Menu,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'

import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Input } from '~/components/ui/input'
import { SidebarContent } from '~/components/ui/sidebar'
import { cn } from '~/lib/utils'

import type { LibraryAction } from '../functions'
import { currentShelf, shelves } from '../library'
import { useLibraryChange } from '../use-library-change'

const icons = {
  all: LibraryBig,
  wanted: CircleArrowRight,
  reading: BookOpen,
  finished: CircleCheck,
}
const row =
  'flex h-10 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground'

function selectName(input: HTMLInputElement | null) {
  input?.focus()
  input?.select()
}

export function LibrarySidebar({ closeMobile }: { closeMobile: () => void }) {
  const library = useLoaderData({ from: '/_auth/_app/books' })
  const shelf = useSearch({ strict: false, select: (search) => search.shelf })
  const active = currentShelf(library, shelf)
  const router = useRouter()
  const change = useLibraryChange()
  const [editing, setEditing] = useState<{ id?: string; name: string }>()
  const [deleting, setDeleting] = useState<{ id: string; name: string }>()
  const [pending, setPending] = useState(false)

  async function save(action: LibraryAction) {
    setPending(true)
    try {
      if (!(await change(action))) return
      setEditing(undefined)
      setDeleting(undefined)
      if (action.type === 'delete' && action.id === shelf) {
        await router.navigate({ to: '/books', search: {}, replace: true })
      }
    } finally {
      setPending(false)
    }
  }

  function link(id: string, name: string, Icon: typeof Menu) {
    return (
      <Link
        to='/books'
        search={id === 'all' ? {} : { shelf: id }}
        activeOptions={{ exact: true }}
        onClick={closeMobile}
        aria-current={active.id === id ? 'page' : undefined}
        className={cn(
          row,
          active.id === id && 'bg-foreground/10 text-foreground hover:bg-foreground/10',
        )}
      >
        <Icon />
        <span className='truncate'>{name}</span>
      </Link>
    )
  }

  return (
    <SidebarContent className='gap-7 px-2 py-5'>
      <nav aria-label='书库' className='flex flex-col gap-1'>
        <h2 className='mb-2 px-3 text-base font-bold'>书库</h2>
        {shelves.map(({ id, name }) => (
          <div key={id} className='flex'>
            {link(id, name, icons[id])}
          </div>
        ))}
      </nav>
      <nav aria-label='我的藏书' className='flex flex-col gap-1'>
        <h2 className='mb-2 px-3 text-base font-bold'>我的藏书</h2>
        {library.collections.map(({ id, name }) => (
          <div key={id} className='flex items-center'>
            {link(id, name, Menu)}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button size='icon-sm' variant='ghost' aria-label={`管理藏书「${name}」`} />
                }
              >
                <Ellipsis />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end'>
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => setEditing({ id, name })}>
                    <Pencil />
                    重新命名
                  </DropdownMenuItem>
                  <DropdownMenuItem variant='destructive' onClick={() => setDeleting({ id, name })}>
                    <Trash2 />
                    删除藏书
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
        {editing ? (
          <form
            className='flex items-center gap-1 px-1'
            onSubmit={(event) => {
              event.preventDefault()
              const name = editing.name.trim()
              if (!name || pending) return
              void save(
                editing.id ? { type: 'rename', id: editing.id, name } : { type: 'create', name },
              )
            }}
          >
            <Input
              ref={selectName}
              maxLength={100}
              aria-label='藏书名称'
              placeholder='藏书名称'
              value={editing.name}
              disabled={pending}
              onChange={(event) => setEditing({ ...editing, name: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing) setEditing(undefined)
              }}
            />
            <Button
              type='submit'
              size='icon-sm'
              aria-label='保存藏书'
              disabled={pending || !editing.name.trim()}
            >
              <Check />
            </Button>
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              aria-label='取消'
              disabled={pending}
              onClick={() => setEditing(undefined)}
            >
              <X />
            </Button>
          </form>
        ) : (
          <button
            type='button'
            className={cn(row, 'flex-none')}
            onClick={() => setEditing({ name: '' })}
          >
            <Plus />
            新建藏书
          </button>
        )}
      </nav>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined)
        }}
        title='删除藏书'
        description={`删除「${deleting?.name}」？其中的图书仍会保留在书库中。`}
        pending={pending}
        onConfirm={() => {
          if (deleting) void save({ type: 'delete', id: deleting.id })
        }}
      />
    </SidebarContent>
  )
}
