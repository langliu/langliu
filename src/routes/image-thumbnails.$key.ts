import { createFileRoute } from '@tanstack/react-router'

import { serveImageThumbnail } from '~/app/image-thumbnail.server'

export const Route = createFileRoute('/image-thumbnails/$key')({
  server: {
    handlers: {
      GET: ({ params, request }) => serveImageThumbnail(request, params.key),
    },
  },
})
