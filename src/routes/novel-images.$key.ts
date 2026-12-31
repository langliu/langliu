import { createFileRoute } from '@tanstack/react-router'

import { servePrivateImage } from '~/app/private-image.server'
import { bookImageContentType, bookImageObjectKey } from '~/features/books/images'

export const Route = createFileRoute('/novel-images/$key')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        servePrivateImage(request, bookImageContentType(params.key), () =>
          bookImageObjectKey(params.key),
        ),
    },
  },
})
