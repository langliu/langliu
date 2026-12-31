import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { Reader } from '~/features/books/components/reader'
import { getChapter, getReaderSnapshot } from '~/features/books/functions'

export const Route = createFileRoute('/_auth/_app/books/$bookId/read/$chapterId')({
  loader: async ({ params }) => ({
    chapter: await getChapter({ data: { bookId: params.bookId, id: params.chapterId } }),
    // 只有 SSR 需要：客户端导航时设置就在 localStorage 里，不必再请求一次
    readerSnapshot: typeof document === 'undefined' ? await getReaderSnapshot() : null,
  }),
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
