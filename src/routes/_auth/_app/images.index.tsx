import { createFileRoute, getRouteApi } from '@tanstack/react-router'

import { ImageStudio } from '~/features/image/components/studio'

const imagesRoute = getRouteApi('/_auth/_app/images')

export const Route = createFileRoute('/_auth/_app/images/')({
  component: ImageStudioPage,
})

function ImageStudioPage() {
  const { gallery } = imagesRoute.useLoaderData()
  return <ImageStudio {...gallery} />
}
