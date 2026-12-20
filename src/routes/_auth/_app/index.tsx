import { createFileRoute, useLoaderData } from '@tanstack/react-router'
import { z } from 'zod'

import { NavBoard } from '~/features/nav/components/nav-board'

export const Route = createFileRoute('/_auth/_app/')({
  validateSearch: z.object({
    cat: z.string().optional(),
    home: z.literal('nav').optional().catch(undefined),
  }),
  component: NavPage,
})

function NavPage() {
  const { board } = useLoaderData({ from: '/_auth/_app' })
  const { cat } = Route.useSearch()

  return <NavBoard board={board} activeCat={cat} />
}
