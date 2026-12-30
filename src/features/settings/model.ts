import { z } from 'zod'

import { apiKeySettingKeys, type ApiKeySettingKey } from '~/lib/api-keys.server'

export type SettingKey = ApiKeySettingKey

export type SettingDef = {
  key: SettingKey
  label: string
  hint: string
}

export const settingDefs: SettingDef[] = [
  {
    key: 'ark_api_key',
    label: '火山方舟 API Key',
    hint: '用于 Seedream 5.5 生图，在 console.volcengine.com/ark 创建',
  },
  {
    key: 'bailian_api_key',
    label: '阿里百炼 API Key',
    hint: '用于千问图像 / 万相生图（Token Plan），在百炼控制台创建',
  },
  {
    key: 'apimart_api_key',
    label: 'APIMart API Key',
    hint: '用于 Muse Image 2.0 Ext 生图，在 apimart.ai 控制台创建',
  },
  {
    key: 'openrouter_api_key',
    label: 'OpenRouter API Key',
    hint: '用于 Muse Image 2、Grok Imagine Image 2.0 和 MAI-Image-2.7 生图，在 openrouter.ai/settings/keys 创建',
  },
]

/** 前端只展示打码后的 Key */
export function maskKey(value: string) {
  if (value.length <= 8) return '••••••'
  return `${value.slice(0, 4)}••••••${value.slice(-4)}`
}

export const settingKeyEnum = z.enum(apiKeySettingKeys)
