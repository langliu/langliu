import { createFileRoute, getRouteApi } from '@tanstack/react-router'

import { ImageHistory } from '~/features/image/components/studio'

const imagesRoute = getRouteApi('/_auth/_app/images')

export const Route = createFileRoute('/_auth/_app/images/history')({
  head: () => ({ meta: [{ title: '历史任务 · AI 生图' }] }),
  component: ImageHistoryPage,
})

function ImageHistoryPage() {
  const { gallery } = imagesRoute.useLoaderData()
  return <ImageHistory images={gallery.images} />
}
