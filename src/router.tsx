import { createRouter } from '@tanstack/react-router'

import { ErrorStatus, NotFoundStatus } from './app/status-pages'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  return createRouter({
    routeTree,
    defaultPreload: 'intent',
    scrollRestoration: true,
    // 提示显示在出错页面原来的位置：带侧栏的页面留在侧栏里，阅读页整屏显示
    defaultNotFoundComponent: NotFoundStatus,
    defaultErrorComponent: ErrorStatus,
  })
}
