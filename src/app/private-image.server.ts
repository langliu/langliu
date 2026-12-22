import { getAuth } from '~/auth/auth.server'
import { getImageBucket } from '~/lib/storage.server'

/** 未登录、非法 key 和对象缺失对外统一返回 404。 */
export function imageNotFound() {
  return new Response('Not Found', {
    status: 404,
    headers: { 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' },
  })
}

/** 返回已登录的用户 ID，未登录返回 null；对象路径只用这个已验证的 ID 构造。 */
export async function privateImageOwner(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers })
  return session?.user.id ?? null
}

export function privateImageResponse(body: BodyInit, contentType: string) {
  return new Response(body, {
    headers: {
      'x-content-type-options': 'nosniff',
      'content-type': contentType,
      // UUID key 不可变，仅允许浏览器本地缓存。
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })
}

export async function servePrivateImage(
  request: Request,
  contentType: string | undefined,
  objectKey: (ownerId: string) => string,
) {
  if (!contentType) return imageNotFound()
  const ownerId = await privateImageOwner(request)
  if (!ownerId) return imageNotFound()
  const object = await getImageBucket()?.get(objectKey(ownerId))
  if (!object) return imageNotFound()
  return privateImageResponse(object.body, contentType)
}
