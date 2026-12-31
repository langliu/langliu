import { createFileRoute, redirect } from '@tanstack/react-router'

import { getCachedSession } from '~/auth/session'

// 个人导航、图书、项目和 RSS 共用登录守卫；公开的影视导航不经过此布局。
export const Route = createFileRoute('/_auth')({
  beforeLoad: async ({ location }) => {
    const session = await getCachedSession()
    if (!session) {
      // 记下想去的站内页面，登录后跳回来
      throw redirect({ to: '/login', search: { redirect: location.href } })
    }
    return { email: session.user.email, ownerId: session.user.id, navHome: session.navHome }
  },
})
