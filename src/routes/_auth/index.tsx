import { createFileRoute, redirect } from '@tanstack/react-router'

// 网站导航在 /nav。根路径只做跳转：勾选了「将个人导航设为首页」就去导航，否则去工作台；
// 旧的 /?cat=… 链接带着参数原样转到 /nav。
export const Route = createFileRoute('/_auth/')({
  beforeLoad: ({ context, location }) => {
    if (location.searchStr) {
      throw redirect({ href: `/nav${location.searchStr}`, replace: true })
    }
    throw redirect({ to: context.navHome ? '/nav' : '/dashboard', replace: true })
  },
})
