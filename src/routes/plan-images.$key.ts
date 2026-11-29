import { createFileRoute } from '@tanstack/react-router'

import { getAuth } from '~/lib/auth'
import { getCoverBucket } from '~/lib/covers'
import { planImageContentType, planImageObjectKey } from '~/lib/plan-image'

export const Route = createFileRoute('/plan-images/$key')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const headers = {
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
        }
        const notFound = () => new Response('Not Found', { status: 404, headers })
        const contentType = planImageContentType(params.key)
        if (!contentType) return notFound()
        const session = await getAuth().api.getSession({ headers: request.headers })
        if (!session) return notFound()
        const object = await getCoverBucket()?.get(planImageObjectKey(session.user.id, params.key))
        if (!object) return notFound()
        return new Response(object.body, { headers: { ...headers, 'content-type': contentType } })
      },
    },
  },
})
