import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { Reader } from '~/features/novels/components/reader'
import { getChapter, getReaderSnapshot } from '~/features/novels/functions'

export const Route = createFileRoute('/_auth/read/$novelId/$chapterId')({
  loader: async ({ params }) => ({
    chapter: await getChapter({ data: { novelId: params.novelId, id: params.chapterId } }),
    // 只有 SSR 需要：客户端导航时设置就在 localStorage 里，不必再请求一次
    readerSnapshot: typeof document === 'undefined' ? await getReaderSnapshot() : null,
  }),
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [{ title: `${loaderData.chapter.chapter.title} · ${loaderData.chapter.novelName}` }]
      : [],
  }),
  component: ReaderPage,
})

function ReaderPage() {
  const detail = useLoaderData({ from: '/_auth/read/$novelId' })
  const { chapter, readerSnapshot } = Route.useLoaderData()

  return <Reader detail={detail} chapter={chapter} serverSnapshot={readerSnapshot} />
}
