import { createFileRoute } from '@tanstack/react-router'

import { serveVideoIcon } from '~/features/video/icon.server'

export const Route = createFileRoute('/icon')({
  server: {
    handlers: {
      GET: ({ request }) => serveVideoIcon(request),
    },
  },
})
