import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { BookLayout } from '~/features/books/components/book-layout'
import { getLibrary } from '~/features/books/functions'

export const Route = createFileRoute('/_auth/_app/books')({
  // shortcut: 阅读页也在 /books 下，直开时会顺带跑 getLibrary 和 _app 的 loadShellData；数据变重时拆到只用侧栏的页面
  loader: () => getLibrary(),
  head: () => ({ meta: [{ title: '图书' }] }),
  component: BooksLayout,
})

function BooksLayout() {
  const { books } = useLoaderData({ from: '/_auth/_app' })

  return <BookLayout books={books} />
}
