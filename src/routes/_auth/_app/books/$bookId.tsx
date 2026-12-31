import { createFileRoute } from '@tanstack/react-router'

import { getBook } from '~/features/books/functions'

// 详情、章节编辑都挂在下面，共用这里取到的图书信息
export const Route = createFileRoute('/_auth/_app/books/$bookId')({
  loader: ({ params }) => getBook({ data: { id: params.bookId } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData?.name ?? '图书' }] }),
})
