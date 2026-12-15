import { createFileRoute } from '@tanstack/react-router'

import { servePrivateImage } from '~/app/private-image.server'
import { planImageContentType, planImageObjectKey } from '~/features/plan/images'

export const Route = createFileRoute('/plan-images/$key')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        servePrivateImage(request, planImageContentType(params.key), (ownerId) =>
          planImageObjectKey(ownerId, params.key),
        ),
    },
  },
})
