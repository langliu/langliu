import { Dialog } from '@base-ui/react/dialog'
import { AlignLeft, Check, Plus, X } from 'lucide-react'
import { useState } from 'react'

import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'

import type { LibraryAction } from '../functions'
import type { Library } from '../library'
import type { BookSummary } from '../model'
import { useLibraryChange } from '../use-library-change'

const row =
  'relative flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-medium enabled:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-wait not-first:before:absolute not-first:before:inset-x-0 not-first:before:top-0 not-first:before:ml-12 not-first:before:h-px not-first:before:bg-border'

function focusName(input: HTMLInputElement | null) {
  input?.focus()
}

export function AddToCollectionDialog({
  book,
  collections,
  onClose,
}: {
  book: Pick<BookSummary, 'id' | 'name'>
  collections: Library['collections']
  onClose: () => void
}) {
  const change = useLibraryChange()
  const [name, setName] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function save(action: LibraryAction) {
    if (pending) return
    setPending(true)
    try {
      if ((await change(action)) && action.type === 'create') setName(null)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog.Root
      defaultOpen
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className='fixed inset-0 z-50 bg-black/20 backdrop-blur-xs' />
        <Dialog.Popup className='fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl bg-secondary text-foreground shadow-2xl ring-1 ring-foreground/10 outline-none'>
          <header className='relative flex min-h-16 shrink-0 items-center justify-center px-14'>
            <Dialog.Title className='text-base font-semibold'>添加到藏书</Dialog.Title>
            <Dialog.Description className='sr-only'>
              选择《{book.name}》所属的藏书，可多选，再次点击可移出。
            </Dialog.Description>
            <Dialog.Close
              render={
                <Button
                  variant='outline'
                  size='icon'
                  className='absolute right-3 rounded-full'
                  aria-label='关闭'
                />
              }
            >
              <X />
            </Dialog.Close>
          </header>
          <div
            className='min-h-0 overflow-y-auto overscroll-contain px-4 pt-2 pb-6 sm:px-5'
            aria-busy={pending}
          >
            <div className='overflow-hidden rounded-2xl bg-card'>
              {collections.map(({ id, name, bookIds }) => {
                const checked = bookIds.includes(book.id)
                return (
                  <button
                    key={id}
                    type='button'
                    className={row}
                    aria-pressed={checked}
                    disabled={pending}
                    onClick={() =>
                      void save({ type: 'membership', id, bookId: book.id, enabled: !checked })
                    }
                  >
                    <AlignLeft className='size-5 shrink-0 text-muted-foreground' />
                    <span className='flex-1 truncate' title={name}>
                      {name}
                    </span>
                    {checked && <Check className='size-4 shrink-0 text-brand' />}
                    <span className='text-muted-foreground tabular-nums'>{bookIds.length}</span>
                  </button>
                )
              })}
              {name === null ? (
                <button
                  type='button'
                  className={row}
                  disabled={pending}
                  onClick={() => setName('')}
                >
                  <Plus className='size-5 text-muted-foreground' />
                  新建藏书…
                </button>
              ) : (
                <form
                  className='flex items-center gap-2 p-3 not-first:border-t'
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (name.trim())
                      void save({ type: 'create', name: name.trim(), bookId: book.id })
                  }}
                >
                  <Input
                    ref={focusName}
                    aria-label='藏书名称'
                    placeholder='藏书名称'
                    maxLength={100}
                    value={name}
                    disabled={pending}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                        event.stopPropagation()
                        setName(null)
                      }
                    }}
                  />
                  <Button type='submit' size='sm' disabled={pending || !name.trim()}>
                    创建并加入
                  </Button>
                  <Button
                    type='button'
                    size='icon-sm'
                    variant='ghost'
                    disabled={pending}
                    aria-label='取消新建'
                    onClick={() => setName(null)}
                  >
                    <X />
                  </Button>
                </form>
              )}
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
