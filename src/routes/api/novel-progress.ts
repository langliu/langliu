import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { getAuth } from '~/auth/auth.server'
import { saveReadingProgress } from '~/features/novels/store.server'
import { getDb } from '~/lib/db.server'

const progressSchema = z.object({
  novelId: z.string().trim().min(1).max(128),
  chapterId: z.string().trim().min(1).max(128),
  scrollRatio: z.number().min(0).max(1),
  blockIndex: z.number().int().min(0).max(100_000).nullable().optional(),
})

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) {
    return true
  }
  try {
    return origin === new URL(request.url).origin
  } catch {
    return false
  }
}

export const Route = createFileRoute('/api/novel-progress')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) {
          return new Response('Forbidden', { status: 403 })
        }

        const contentType = request.headers.get('content-type') ?? ''
        if (!contentType.toLowerCase().startsWith('application/json')) {
          return new Response('Unsupported Media Type', { status: 415 })
        }

        const session = await getAuth().api.getSession({ headers: request.headers })
        if (!session) {
          return new Response('Unauthorized', { status: 401 })
        }

        let raw: unknown
        try {
          raw = await request.json()
        } catch {
          return new Response('Bad Request', { status: 400 })
        }

        const parsed = progressSchema.safeParse(raw)
        if (!parsed.success) {
          return new Response('Bad Request', { status: 400 })
        }

        const ok = await saveReadingProgress(getDb(), session.user.id, parsed.data)
        if (!ok) {
          return new Response('Not Found', { status: 404 })
        }
        return new Response(null, { status: 204 })
      },
    },
  },
})
