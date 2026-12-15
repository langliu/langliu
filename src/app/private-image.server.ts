import { getAuth } from '~/auth/auth.server'
import { getImageBucket } from '~/lib/storage.server'

function notFound() {
  return new Response('Not Found', {
    status: 404,
    headers: { 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' },
  })
}

/** 未登录、非法 key 和对象缺失统一返回 404；对象路径只用已验证的用户 ID 构造。 */
export async function servePrivateImage(
  request: Request,
  contentType: string | undefined,
  objectKey: (ownerId: string) => string,
) {
  if (!contentType) return notFound()
  const session = await getAuth().api.getSession({ headers: request.headers })
  if (!session) return notFound()
  const object = await getImageBucket()?.get(objectKey(session.user.id))
  if (!object) return notFound()
  return new Response(object.body, {
    headers: {
      'x-content-type-options': 'nosniff',
      'content-type': contentType,
      // UUID key 不可变，仅允许浏览器本地缓存。
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })
}
