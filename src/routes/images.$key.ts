import { createFileRoute } from '@tanstack/react-router'

import { servePrivateImage } from '~/app/private-image.server'
import { imageContentType, imageObjectKey } from '~/features/image/model'

export const Route = createFileRoute('/images/$key')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        servePrivateImage(request, imageContentType(params.key), (ownerId) =>
          imageObjectKey(ownerId, params.key),
        ),
    },
  },
})
