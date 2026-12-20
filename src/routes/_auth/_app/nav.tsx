import { createFileRoute, useLoaderData } from '@tanstack/react-router'
import { z } from 'zod'

import { NavBoard } from '~/features/nav/components/nav-board'

// 网站导航：登录后按分类浏览站点
export const Route = createFileRoute('/_auth/_app/nav')({
  validateSearch: z.object({
    cat: z.string().optional(),
    home: z.literal('nav').optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: '个人导航' }] }),
  component: NavPage,
})

function NavPage() {
  const { board } = useLoaderData({ from: '/_auth/_app' })
  const { cat } = Route.useSearch()

  return <NavBoard board={board} activeCat={cat} />
}
