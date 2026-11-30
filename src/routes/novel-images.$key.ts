import { createFileRoute } from '@tanstack/react-router'

import { getAuth } from '~/lib/auth'
import { getCoverBucket } from '~/lib/covers'
import { novelImageContentType, novelImageObjectKey } from '~/lib/novel-image'

export const Route = createFileRoute('/novel-images/$key')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const baseHeaders = {
          'x-content-type-options': 'nosniff',
        }
        const notFound = () =>
          new Response('Not Found', {
            status: 404,
            headers: { ...baseHeaders, 'cache-control': 'private, no-store' },
          })
        const contentType = novelImageContentType(params.key)
        if (!contentType) {
          return notFound()
        }
        const session = await getAuth().api.getSession({ headers: request.headers })
        if (!session) {
          return notFound()
        }
        const object = await getCoverBucket()?.get(novelImageObjectKey(params.key))
        if (!object) {
          return notFound()
        }
        return new Response(object.body, {
          headers: {
            ...baseHeaders,
            'content-type': contentType,
            // UUID key 不可变，private 允许浏览器本地缓存但避免公共节点跨用户缓存
            'cache-control': 'private, max-age=31536000, immutable',
          },
        })
      },
    },
  },
})
