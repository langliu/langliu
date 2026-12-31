import { createFileRoute } from '@tanstack/react-router'

import { BookLayout } from '~/features/books/components/book-layout'
import { getBook } from '~/features/books/functions'

// 详情、章节编辑都挂在下面，共用这里取到的图书信息
export const Route = createFileRoute('/_auth/_app/books/$bookId')({
  // 同一本书内跳转时父路由会复用旧目录。其他设备新增章节后，先刷新目录再定位。
  beforeLoad: ({ matches, routeId }): { missingChapter: boolean } => {
    const reader = matches.find(
      (match) => match.routeId === '/_auth/_app/books/$bookId/read/$chapterId',
    )
    const detail = matches.find((match) => match.routeId === routeId)?.loaderData
    if (!reader || !detail) return { missingChapter: false }
    const contains = (chapter: { id: string }) => chapter.id === reader.params.chapterId
    return {
      missingChapter:
        !detail.looseChapters.some(contains) &&
        !detail.volumes.some((volume) => volume.chapters.some(contains)),
    }
  },
  shouldReload: ({ context }) => context.missingChapter || undefined,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params }) => getBook({ data: { id: params.bookId } }),
  },
  component: BookPage,
  head: ({ loaderData }) => ({ meta: [{ title: loaderData?.name ?? '图书' }] }),
})

function BookPage() {
  const detail = Route.useLoaderData()
  return <BookLayout book={detail} />
}
