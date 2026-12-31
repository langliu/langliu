import { Link, useRouter } from '@tanstack/react-router'
import { BookOpen, FileUp, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { PageHeader } from '~/components/page-header'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { cn } from '~/lib/utils'

import { currentShelf, shelfBookIds, type Library } from '../library'
import { type BookStatus, type BookSummary, bookStatuses, bookStatusLabels } from '../model'
import { AddToCollectionDialog } from './add-to-collection-dialog'
import { BookForm } from './book-form'
import { BookGrid } from './book-grid'
import { ImportSheet } from './import-sheet'
import { bookStatusDot } from './status-dot'

export function BookList({
  books,
  library,
  shelf,
}: {
  books: BookSummary[]
  library: Library
  shelf?: string
}) {
  const router = useRouter()
  const [collecting, setCollecting] = useState<BookSummary | null>(null)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | BookStatus>('all')
  const active = currentShelf(library, shelf)
  const shelfBooks = useMemo(() => {
    const ids = shelfBookIds(library, active)
    if (!ids) return books
    const selected = books.filter((book) => ids.has(book.id))
    if (active.id === 'reading') {
      selected.sort(
        (a, b) => (b.readingProgress?.updatedAt ?? 0) - (a.readingProgress?.updatedAt ?? 0),
      )
    }
    return selected
  }, [books, library, active])
  const keyword = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!keyword && statusFilter === 'all') return shelfBooks
    return shelfBooks.filter(
      (book) =>
        (statusFilter === 'all' || book.status === statusFilter) &&
        (!keyword ||
          book.name.toLowerCase().includes(keyword) ||
          book.author?.toLowerCase().includes(keyword)),
    )
  }, [shelfBooks, keyword, statusFilter])

  async function onCreated(id: string) {
    await router.invalidate()
    await router.navigate({ to: '/books/$bookId', params: { bookId: id } })
  }

  return (
    <>
      <PageHeader
        title={active.id === 'all' ? '全部图书' : active.name}
        description={`${shelfBooks.length} 本`}
        actions={
          <>
            <Button size='sm' variant='outline' onClick={() => setImporting(true)}>
              <FileUp data-icon='inline-start' />
              导入图书
            </Button>
            <Button size='sm' onClick={() => setCreating(true)}>
              <Plus data-icon='inline-start' />
              新增图书
            </Button>
          </>
        }
      />
      <div className='flex min-w-0 flex-1 flex-col gap-7 p-4 sm:p-6 lg:p-9'>
        {shelfBooks.length > 0 && (
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='relative w-full sm:max-w-xs'>
              <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                type='search'
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder='搜索书名或作者…'
                aria-label='搜索图书'
                className='rounded-full bg-card/70 pl-9'
              />
            </div>
            <fieldset aria-label='连载状态' className='flex items-center gap-1'>
              {(['all', ...bookStatuses] as const).map((status) => (
                <Button
                  key={status}
                  size='sm'
                  variant={statusFilter === status ? 'secondary' : 'ghost'}
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                  className='rounded-full'
                >
                  {status !== 'all' && (
                    <span className={cn('size-1.5 rounded-full', bookStatusDot[status])} />
                  )}
                  {status === 'all' ? '全部' : bookStatusLabels[status]}
                </Button>
              ))}
            </fieldset>
          </div>
        )}
        {filtered.length ? (
          <BookGrid books={filtered} library={library} onAddToCollection={setCollecting} />
        ) : (
          <div className='flex flex-1 flex-col items-center justify-center gap-3 py-20 text-center'>
            <BookOpen className='size-10 text-muted-foreground' />
            {shelfBooks.length ? (
              <>
                <p>没有符合筛选条件的图书</p>
                <Button
                  variant='outline'
                  onClick={() => {
                    setQuery('')
                    setStatusFilter('all')
                  }}
                >
                  重置筛选
                </Button>
              </>
            ) : active.id === 'all' ? (
              <>
                <p>书库还是空的</p>
                <p className='text-sm text-muted-foreground'>
                  导入 TXT 或 EPUB，或新增一本图书开始创作。
                </p>
              </>
            ) : (
              <>
                <p className='max-w-full wrap-anywhere'>「{active.name}」中还没有图书</p>
                <p className='text-sm text-muted-foreground'>
                  {active.id === 'reading'
                    ? '开始阅读后，可以在这里继续上次的进度。'
                    : '在封面下方点按「…」，将图书加入这里。'}
                </p>
                <Link to='/books' search={{}} className='text-sm text-brand hover:underline'>
                  浏览全部图书
                </Link>
              </>
            )}
          </div>
        )}
      </div>
      {collecting && (
        <AddToCollectionDialog
          book={collecting}
          collections={library.collections}
          onClose={() => setCollecting(null)}
        />
      )}
      <BookForm open={creating} onOpenChange={setCreating} book={null} onSaved={onCreated} />
      <ImportSheet
        open={importing}
        onOpenChange={setImporting}
        book={null}
        onImported={onCreated}
      />
    </>
  )
}
