import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'

export const getDashboardData = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator(z.iso.date())
  .handler(async ({ context: { db, ownerId }, data }) => {
    const { loadDashboard } = await import('./dashboard-store.server')
    return loadDashboard(db, ownerId, data)
  })
