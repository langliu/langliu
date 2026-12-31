import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { BookManage } from '~/features/books/components/book-manage'

export const Route = createFileRoute('/_auth/_app/books/$bookId/')({
  component: ManagePage,
})

function ManagePage() {
  const detail = useLoaderData({ from: '/_auth/_app/books/$bookId' })

  return <BookManage detail={detail} />
}
