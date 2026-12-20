import { createMiddleware, createServerFn } from '@tanstack/react-start'

async function currentSession() {
  const [{ getRequestHeaders }, { getAuth }] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('./auth.server'),
  ])
  return getAuth().api.getSession({ headers: getRequestHeaders() })
}

export const getSession = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await currentSession()
  if (!session) return null
  const { getCookie } = await import('@tanstack/react-start/server')
  return { ...session, navHome: getCookie(`nav-home-${session.user.id}`) === '1' }
})

// 路由守卫只管页面跳转；server function 是可以直接调用的接口，读写私有数据的函数都要挂上它。
export const authMiddleware = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const [session, { getDb }] = await Promise.all([currentSession(), import('~/lib/db.server')])
  if (!session) {
    throw new Error('请先登录')
  }
  return next({ context: { ownerId: session.user.id, db: getDb() } })
})

export const needsSetup = createServerFn({ method: 'GET' }).handler(async () => {
  const { firstUserId } = await import('./users.server')
  return (await firstUserId()) === undefined
})
