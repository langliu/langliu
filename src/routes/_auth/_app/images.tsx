import { createFileRoute, Outlet } from '@tanstack/react-router'

export const Route = createFileRoute('/_auth/_app/images')({
  head: () => ({ meta: [{ title: 'AI 生图' }] }),
  component: () => <Outlet />,
})
