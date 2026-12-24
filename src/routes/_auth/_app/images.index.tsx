import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { z } from 'zod'

import { ImageStudio } from '~/features/image/components/studio'

const imagesRoute = getRouteApi('/_auth/_app/images')

export const Route = createFileRoute('/_auth/_app/images/')({
  validateSearch: z.object({ reuse: z.string().optional().catch(undefined) }),
  component: ImageStudioPage,
})

function ImageStudioPage() {
  const { gallery } = imagesRoute.useLoaderData()
  const { reuse } = Route.useSearch()
  return <ImageStudio {...gallery} reuseId={reuse} />
}
