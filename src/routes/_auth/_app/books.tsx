import { createFileRoute } from '@tanstack/react-router'

import { getLibrary } from '~/features/books/functions'

export const Route = createFileRoute('/_auth/_app/books')({
  loader: () => getLibrary(),
  head: () => ({ meta: [{ title: '图书' }] }),
})
