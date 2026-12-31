import { Outlet, useRouterState } from '@tanstack/react-router'

import { PageHeader } from '~/components/page-header'

import { formatWords, READER_PATH_RE, type BookDetail } from '../model'

export function BookLayout({ book }: { book: BookDetail }) {
  // 同 _app.tsx：按已渲染的叶子路由判断当前图书，页头和页面一起切换
  const pathname = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? '',
  })
  // 阅读页整页显示，不带书名页头
  return (
    <>
      {!READER_PATH_RE.test(pathname) && (
        <PageHeader
          title={book.name}
          description={`${book.chapterCount} 章 · ${formatWords(book.wordCount)} 字`}
        />
      )}
      <Outlet />
    </>
  )
}
