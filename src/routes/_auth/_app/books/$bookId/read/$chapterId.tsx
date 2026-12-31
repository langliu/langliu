import { createFileRoute, notFound, useLoaderData } from '@tanstack/react-router'

import { Reader } from '~/features/books/components/reader'
import { getChapter, getReaderSnapshot } from '~/features/books/functions'
import { chapterContent } from '~/features/books/model'

export const Route = createFileRoute('/_auth/_app/books/$bookId/read/$chapterId')({
  loader: async ({ params, parentMatchPromise }) => {
    const [parent, body, readerSnapshot] = await Promise.all([
      parentMatchPromise,
      getChapter({ data: { bookId: params.bookId, id: params.chapterId } }),
      // 客户端导航时设置就在 localStorage 里。
      typeof document === 'undefined' ? getReaderSnapshot() : null,
    ])
    const chapter = parent.loaderData && chapterContent(parent.loaderData, body)
    if (!chapter) throw notFound()
    return { chapter, readerSnapshot }
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [{ title: `${loaderData.chapter.chapter.title} · ${loaderData.chapter.bookName}` }]
      : [],
  }),
  component: ReaderPage,
})

function ReaderPage() {
  const detail = useLoaderData({ from: '/_auth/_app/books/$bookId' })
  const { chapter, readerSnapshot } = Route.useLoaderData()

  return <Reader detail={detail} chapter={chapter} serverSnapshot={readerSnapshot} />
}
