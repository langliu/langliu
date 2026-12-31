import { createFileRoute, useLoaderData } from '@tanstack/react-router'

import { BookList } from '~/features/books/components/book-list'
import { listBooks } from '~/features/books/functions'

export const Route = createFileRoute('/_auth/_app/books/')({
  validateSearch: (search): { shelf?: string } => ({
    shelf: typeof search.shelf === 'string' ? search.shelf : undefined,
  }),
  loader: () => listBooks(),
  component: ListPage,
})

function ListPage() {
  const books = Route.useLoaderData()

  const library = useLoaderData({ from: '/_auth/_app/books' })
  const { shelf } = Route.useSearch()
  return <BookList key={shelf} books={books} library={library} shelf={shelf} />
}
