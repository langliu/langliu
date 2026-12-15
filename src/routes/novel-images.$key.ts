import { createFileRoute } from '@tanstack/react-router'

import { servePrivateImage } from '~/app/private-image.server'
import { novelImageContentType, novelImageObjectKey } from '~/features/novels/images'

export const Route = createFileRoute('/novel-images/$key')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        servePrivateImage(request, novelImageContentType(params.key), () =>
          novelImageObjectKey(params.key),
        ),
    },
  },
})
