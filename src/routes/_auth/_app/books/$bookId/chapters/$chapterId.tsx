import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { ChapterEditor } from '~/features/books/components/chapter-editor'
import { getChapter } from '~/features/books/functions'

export const Route = createFileRoute('/_auth/_app/books/$bookId/chapters/$chapterId')({
  loader: ({ params }) => getChapter({ data: { bookId: params.bookId, id: params.chapterId } }),
  component: EditChapterPage,
})

function EditChapterPage() {
  const detail = useLoaderData({ from: '/_auth/_app/books/$bookId' })
  const { chapter } = Route.useLoaderData()

  // 按 id 重建组件，换一章编辑时表单不会留着上一章的内容
  return <ChapterEditor key={chapter.id} detail={detail} chapter={chapter} />
}
