import * as schema from '@schema'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { env } from 'void/env'

import { getDb } from '~/lib/db.server'

import { firstUserId } from './users.server'

const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1):\d+$/

export function getAuth() {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    // 本地开发的端口不固定（3000 被占用时 Vite 会往后顺延），按请求地址放行 localhost，
    // 否则登录会报 Invalid origin；线上仍然只认 BETTER_AUTH_URL
    trustedOrigins: (request) => {
      if (!import.meta.env.DEV || !request) return []
      const { protocol, host } = new URL(request.url)
      return protocol === 'http:' && LOCAL_HOST.test(host) ? [`${protocol}//${host}`] : []
    },
    database: drizzleAdapter(getDb(), {
      provider: 'sqlite',
      schema,
    }),
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60,
      },
    },
    emailAndPassword: {
      enabled: true,
    },
    hooks: {
      before: createAuthMiddleware(async ({ path }) => {
        if (path === '/sign-up/email' && (await firstUserId()) !== undefined) {
          throw new APIError('FORBIDDEN', { message: '账号已初始化，请直接登录' })
        }
      }),
    },
    plugins: [tanstackStartCookies()],
  })
}
