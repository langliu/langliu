import { createFileRoute, Outlet } from '@tanstack/react-router'

import { listImages } from '~/features/image/functions'

export const Route = createFileRoute('/_auth/_app/images')({
  loader: async () => {
    const gallery = await listImages()
    return { gallery, menu: { imageCount: gallery.images.length } }
  },
  head: () => ({ meta: [{ title: 'AI 生图' }] }),
  component: () => <Outlet />,
})
