import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { authMiddleware } from '~/auth/session'
import { resolveApiKeys, setApiKey } from '~/lib/api-keys.server'

import { maskKey, settingDefs, settingKeyEnum } from './model'

const settingInput = z.object({
  key: settingKeyEnum,
  value: z.string().trim().max(4096),
})

export const getSettings = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context: { db } }) => {
    const keys = await resolveApiKeys(db)
    return settingDefs.map(({ key, label, hint }) => {
      const value = keys[key]
      return { key, label, hint, configured: Boolean(value), masked: value ? maskKey(value) : '' }
    })
  })

export type SettingItem = Awaited<ReturnType<typeof getSettings>>[number]

export const saveSetting = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: unknown) => settingInput.parse(data))
  .handler(async ({ context: { db }, data }) => {
    await setApiKey(db, data.key, data.value)
    return {}
  })
