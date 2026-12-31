import { createFileRoute } from '@tanstack/react-router'

import { ImageHistory } from '~/features/image/components/studio'
import { listImages } from '~/features/image/functions'

export const Route = createFileRoute('/_auth/_app/images/history')({
  loader: async () => {
    const images = await listImages()
    return { images, menu: { imageCount: images.length } }
  },
  head: () => ({ meta: [{ title: '历史任务 · AI 生图' }] }),
  component: ImageHistoryPage,
})

function ImageHistoryPage() {
  const { images } = Route.useLoaderData()
  return <ImageHistory images={images} />
}
