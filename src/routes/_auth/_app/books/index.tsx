import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { BookList } from '~/features/books/components/book-list'

export const Route = createFileRoute('/_auth/_app/books/')({
  validateSearch: (search): { shelf?: string } => ({
    shelf: typeof search.shelf === 'string' ? search.shelf : undefined,
  }),
  component: ListPage,
})

function ListPage() {
  // 书架列表由外层布局取好，这里直接用
  const { books } = useLoaderData({ from: '/_auth/_app' })

  const library = useLoaderData({ from: '/_auth/_app/books' })
  const { shelf } = Route.useSearch()
  return <BookList key={shelf} books={books} library={library} shelf={shelf} />
}
