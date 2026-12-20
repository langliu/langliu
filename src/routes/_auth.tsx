import { createFileRoute, redirect } from '@tanstack/react-router'

import { getSession } from '~/auth/session'

// 个人导航、小说、项目和 RSS 共用登录守卫；公开的影视导航不经过此布局。
export const Route = createFileRoute('/_auth')({
  beforeLoad: async ({ location }) => {
    const session = await getSession()
    if (!session) {
      // 记下想去的站内页面，登录后跳回来
      throw redirect({ to: '/login', search: { redirect: location.href } })
    }
    if (location.pathname === '/' && !location.searchStr && !session.navHome) {
      throw redirect({ to: '/dashboard', replace: true })
    }
    return { email: session.user.email, ownerId: session.user.id, navHome: session.navHome }
  },
})
