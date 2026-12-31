import { Link, useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  BookText,
  CircleCheck,
  Download,
  Ellipsis,
  Heart,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react'
import { type CSSProperties, useMemo, useState } from 'react'

import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { toast } from '~/components/ui/toast'
import { cn } from '~/lib/utils'

import { deleteBook, getBook } from '../functions'
import type { Library } from '../library'
import { type BookDetail, type BookSummary } from '../model'
import { useEpubDownload } from '../use-epub-download'
import { useLibraryChange } from '../use-library-change'
import { BookCover } from './book-cover'
import { BookForm } from './book-form'

const coverLinkClass =
  'relative block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background'

export function BookGrid({ books, library }: { books: BookSummary[]; library: Library }) {
  const membership = useMemo(
    () => ({
      finished: new Set(library.finished),
      wanted: new Set(library.wanted),
      collections: library.collections.map(({ id, name, bookIds }) => ({
        id,
        name,
        bookIds: new Set(bookIds),
      })),
    }),
    [library],
  )
  const change = useLibraryChange()
  const { download, downloading } = useEpubDownload()
  const router = useRouter()
  const removeBook = useServerFn(deleteBook)
  const loadDetail = useServerFn(getBook)
  const [deleting, setDeleting] = useState<BookSummary | null>(null)
  const [pending, setPending] = useState(false)
  const [editing, setEditing] = useState<BookDetail | null>(null)

  async function rename(book: BookSummary) {
    try {
      setEditing(await loadDetail({ data: { id: book.id } }))
    } catch (caught) {
      toast.add({
        title: '操作失败',
        description: caught instanceof Error ? caught.message : '打开编辑失败',
        type: 'error',
      })
    }
  }

  async function copyLink(book: BookSummary) {
    const url = `${window.location.origin}/books/${book.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.add({ title: '已复制图书链接，登录后可查看', type: 'success' })
    } catch {
      toast.add({ title: '复制失败，请手动复制', description: url, type: 'error' })
    }
  }

  async function remove() {
    const book = deleting
    if (!book) {
      return
    }
    setPending(true)
    try {
      await removeBook({ data: { id: book.id } })
      setDeleting(null)
      toast.add({ title: `已移除《${book.name}》`, type: 'success' })
      await router.invalidate()
    } catch (caught) {
      toast.add({
        title: '操作失败',
        description: caught instanceof Error ? caught.message : '移除失败',
        type: 'error',
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <div className='grid grid-cols-2 gap-x-5 gap-y-7 min-[440px]:grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] lg:gap-x-8'>
        {books.map((book, index) => {
          const params = { bookId: book.id }
          const finished = membership.finished.has(book.id)
          const wanted = membership.wanted.has(book.id)
          const progress = book.readingProgress
          const percent = library.percent[book.id]
          const label = finished
            ? '已读完'
            : percent === undefined
              ? '未读'
              : `${Math.round(percent)}%`
          const cover = (
            <BookCover
              src={book.cover}
              name={book.name}
              className='w-full shadow-lg shadow-black/20 dark:shadow-black/50'
            />
          )
          const coverAria =
            book.chapterCount === 0
              ? `查看《${book.name}》详情`
              : progress
                ? `继续阅读《${book.name}》`
                : `开始阅读《${book.name}》`
          return (
            <div
              key={book.id}
              style={{ '--stagger': Math.min(index, 14) } as CSSProperties}
              className='animate-enter group flex min-w-0 flex-col gap-2'
            >
              {book.chapterCount === 0 ? (
                <Link
                  to='/books/$bookId'
                  params={params}
                  className={coverLinkClass}
                  aria-label={coverAria}
                >
                  {cover}
                </Link>
              ) : progress ? (
                <Link
                  to='/books/$bookId/read/$chapterId'
                  params={{ bookId: book.id, chapterId: progress.chapterId }}
                  className={coverLinkClass}
                  aria-label={coverAria}
                >
                  {cover}
                </Link>
              ) : (
                <Link
                  to='/books/$bookId/read'
                  params={params}
                  className={coverLinkClass}
                  aria-label={coverAria}
                >
                  {cover}
                </Link>
              )}

              <div className='flex flex-1 flex-col'>
                <p
                  className='line-clamp-2 text-sm leading-snug font-medium break-words text-foreground'
                  title={book.name}
                >
                  {book.name}
                </p>
                <div className='mt-auto flex items-center justify-between gap-1 pt-0.5'>
                  <span
                    className={cn(
                      'truncate text-xs tabular-nums',
                      finished || label === '未读' ? 'text-muted-foreground' : 'text-brand',
                    )}
                  >
                    {label}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant='ghost'
                          size='icon-sm'
                          aria-label={`${book.name}的更多操作`}
                          className='shrink-0 text-muted-foreground hover:text-foreground'
                        />
                      }
                    >
                      <Ellipsis />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align='end' className='w-56'>
                      <DropdownMenuGroup>
                        <DropdownMenuItem render={<Link to='/books/$bookId' params={params} />}>
                          <BookText />
                          图书详情
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={!book.chapterCount || downloading}
                          onClick={() => void download(book.id)}
                        >
                          <Download />
                          {downloading ? '正在打包…' : '下载 EPUB'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void copyLink(book)}>
                          <Link2 />
                          复制图书链接
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem
                          onClick={() =>
                            void change({ type: 'wanted', bookId: book.id, enabled: !wanted })
                          }
                        >
                          <Heart />
                          {wanted ? '移出欲读清单' : '添加到欲读清单'}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            void change({ type: 'finished', bookId: book.id, enabled: !finished })
                          }
                        >
                          <CircleCheck />
                          {finished ? '撤销已读完' : '标记为已读完'}
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>添加到藏书</DropdownMenuLabel>
                        {library.collections.length === 0 ? (
                          <DropdownMenuItem disabled>请先在侧栏新建藏书</DropdownMenuItem>
                        ) : (
                          membership.collections.map((collection) => (
                            <DropdownMenuCheckboxItem
                              key={collection.id}
                              checked={collection.bookIds.has(book.id)}
                              // 不关闭菜单，方便一次勾选多个藏书
                              closeOnClick={false}
                              onCheckedChange={(enabled) =>
                                void change({
                                  type: 'membership',
                                  id: collection.id,
                                  bookId: book.id,
                                  enabled,
                                })
                              }
                            >
                              <span className='truncate'>{collection.name}</span>
                            </DropdownMenuCheckboxItem>
                          ))
                        )}
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => void rename(book)}>
                          <Pencil />
                          重新命名
                        </DropdownMenuItem>
                        <DropdownMenuItem variant='destructive' onClick={() => setDeleting(book)}>
                          <Trash2 />
                          从书库删除
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={deleting != null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title='移除图书'
        description={`确定移除《${deleting?.name}》？它的 ${deleting?.chapterCount} 章会一起删除，此操作无法撤销。`}
        pending={pending}
        onConfirm={() => void remove()}
      />
      <BookForm
        open={editing != null}
        onOpenChange={(open) => !open && setEditing(null)}
        book={editing}
        onSaved={() => router.invalidate()}
      />
    </>
  )
}
