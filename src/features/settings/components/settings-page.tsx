import { useRouter } from '@tanstack/react-router'
import { KeyRound } from 'lucide-react'
import { useState } from 'react'

import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { toast } from '~/components/ui/toast'

import { saveSetting } from '../functions'
import type { SettingItem } from '../functions'

export function SettingsPage({ items }: { items: SettingItem[] }) {
  const router = useRouter()
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)

  async function save(item: SettingItem) {
    const value = values[item.key]?.trim() ?? ''
    if (!value) {
      toast.add({ title: '请先填写新的 Key', type: 'error' })
      return
    }
    setSaving(item.key)
    try {
      await saveSetting({ data: { key: item.key, value } })
      setValues((current) => ({ ...current, [item.key]: '' }))
      toast.add({ title: `已保存${item.label}`, type: 'success' })
      await router.invalidate()
    } catch (error) {
      toast.add({
        title: '保存失败',
        description: error instanceof Error ? error.message : String(error),
        type: 'error',
      })
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className='mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6'>
      <header className='space-y-1'>
        <h1 className='text-lg font-semibold'>设置</h1>
        <p className='text-sm text-muted-foreground'>
          服务凭证保存在数据库中，立即生效，无需重新部署。
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className='flex items-center gap-2 text-base'>
            <KeyRound className='size-4 text-muted-foreground' />
            AI 生图服务
          </CardTitle>
          <CardDescription>
            各服务的 API Key
            存在数据库里，保存后立即生效；输入框留空则保持不变，右侧「清除」可删除已存的 Key。
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-5'>
          {items.map((item) => (
            <div key={item.key} className='space-y-2'>
              <div className='flex flex-wrap items-center gap-2'>
                <Label htmlFor={`setting-${item.key}`}>{item.label}</Label>
                {item.configured ? (
                  <Badge variant='secondary'>已配置 {item.masked}</Badge>
                ) : (
                  <Badge variant='outline' className='text-muted-foreground'>
                    未配置
                  </Badge>
                )}
              </div>
              <p className='text-xs text-muted-foreground'>{item.hint}</p>
              <div className='flex gap-2'>
                <Input
                  id={`setting-${item.key}`}
                  type='password'
                  autoComplete='off'
                  placeholder={item.configured ? '输入新 Key 以替换，留空保持不变' : '粘贴 API Key'}
                  value={values[item.key] ?? ''}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [item.key]: event.target.value }))
                  }
                />
                <Button onClick={() => save(item)} disabled={saving !== null}>
                  {saving === item.key ? '保存中…' : '保存'}
                </Button>
                {item.configured ? (
                  <Button
                    variant='ghost'
                    className='text-destructive hover:text-destructive'
                    disabled={saving !== null}
                    onClick={async () => {
                      setSaving(item.key)
                      try {
                        await saveSetting({ data: { key: item.key, value: '' } })
                        toast.add({ title: `已清除${item.label}`, type: 'success' })
                        await router.invalidate()
                      } finally {
                        setSaving(null)
                      }
                    }}
                  >
                    清除
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
