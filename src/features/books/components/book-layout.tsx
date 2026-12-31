import { Outlet, useRouterState } from '@tanstack/react-router'

import { PageHeader } from '~/components/page-header'

import { formatWords, READER_PATH_RE, type BookSummary } from '../model'

export function BookLayout({ books }: { books: BookSummary[] }) {
  // 同 _app.tsx：按已渲染的叶子路由判断当前图书，页头和页面一起切换
  const pathname = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? '',
  })
  // 阅读页整页显示，不带书名页头
  const current = READER_PATH_RE.test(pathname)
    ? undefined
    : books.find(
        (book) => pathname === `/books/${book.id}` || pathname.startsWith(`/books/${book.id}/`),
      )

  return (
    <>
      {current && (
        <PageHeader
          title={current.name}
          description={`${current.chapterCount} 章 · ${formatWords(current.wordCount)} 字`}
        />
      )}
      <Outlet />
    </>
  )
}
