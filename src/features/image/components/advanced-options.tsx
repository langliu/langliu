import { ChevronDown } from 'lucide-react'

import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import { Switch } from '~/components/ui/switch'
import { Textarea } from '~/components/ui/textarea'

import { getMaxCount, imageModels, type GenerateOptions } from '../model'

// 保留正在编辑的文本；空宽高不能被当作退出自定义模式，空种子则表示随机。
export type AdvancedDraft = Pick<
  GenerateOptions,
  'count' | 'group' | 'negativePrompt' | 'promptExtend'
> & {
  seed?: string
  width?: string
  height?: string
}

export function advancedOptions(draft: AdvancedDraft) {
  const integer = (text: string) => (/^\d+$/.test(text) ? Number(text) : Number.NaN)
  return {
    ...draft,
    seed: draft.seed ? integer(draft.seed) : undefined,
    width: draft.width === undefined ? undefined : integer(draft.width),
    height: draft.height === undefined ? undefined : integer(draft.height),
  }
}

const extendItems = { default: '模型默认', on: '开启', off: '关闭' }

export function AdvancedOptions({
  options,
  draft,
  referenceCount,
  onChange,
}: {
  options: GenerateOptions
  draft: AdvancedDraft
  referenceCount: number
  onChange: (changes: AdvancedDraft) => void
}) {
  const { model, count = 1, group, promptExtend } = options
  const { maxGroup, maxSeed, negativePrompt, customSize, ...config } = imageModels[model]
  const max = getMaxCount(options, referenceCount)
  const custom = draft.width !== undefined
  if (max <= 1 && !maxGroup && !maxSeed && !negativePrompt && !config.promptExtend && !customSize)
    return null

  return (
    <details className='group'>
      <summary className='flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden'>
        高级选项
        <span className='ms-auto text-xs font-normal text-muted-foreground'>
          {custom && '自定义尺寸 · '}
          {group ? `组图最多 ${count} 张` : `${count} 张`}
        </span>
        <ChevronDown className='size-4 transition-transform group-open:rotate-180' />
      </summary>
      <div className='flex flex-col gap-4 pt-4'>
        {maxGroup && (
          <div className='flex items-center justify-between'>
            <Label htmlFor='image-group'>生成关联组图</Label>
            <Switch
              id='image-group'
              checked={group ?? false}
              onCheckedChange={(group) =>
                onChange({
                  group,
                  count: Math.min(count, getMaxCount({ ...options, group }, referenceCount)),
                })
              }
            />
          </div>
        )}
        {max > 1 && (
          <div className='flex flex-col gap-2'>
            <Label htmlFor='image-count'>{group ? '组图张数上限' : '生成张数'}</Label>
            <Select<number>
              value={count}
              onValueChange={(value) => value && onChange({ count: value })}
            >
              <SelectTrigger id='image-count' className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {Array.from({ length: max }, (_, i) => (
                    <SelectItem key={i + 1} value={i + 1}>
                      {i + 1}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        )}
        {customSize && (
          <div className='flex flex-col gap-2'>
            <div className='flex items-center justify-between'>
              <Label htmlFor='image-custom-size'>自定义尺寸</Label>
              <Switch
                id='image-custom-size'
                checked={custom}
                onCheckedChange={(checked) =>
                  onChange(
                    checked ? { width: '', height: '' } : { width: undefined, height: undefined },
                  )
                }
              />
            </div>
            {custom && (
              <div className='flex gap-3'>
                {(['width', 'height'] as const).map((key) => (
                  <div key={key} className='flex min-w-0 flex-col gap-2'>
                    <Label htmlFor={`image-${key}`}>
                      {key === 'width' ? '宽度' : '高度'}（px）
                    </Label>
                    <Input
                      id={`image-${key}`}
                      inputMode='numeric'
                      required
                      value={draft[key] ?? ''}
                      onChange={(event) => onChange({ [key]: event.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {negativePrompt && (
          <div className='flex flex-col gap-2'>
            <Label htmlFor='image-negative'>负面提示词</Label>
            <Textarea
              id='image-negative'
              placeholder='描述不希望出现的内容'
              value={draft.negativePrompt ?? ''}
              onChange={(event) => onChange({ negativePrompt: event.target.value })}
            />
          </div>
        )}
        {maxSeed !== undefined && (
          <div className='flex flex-col gap-2'>
            <Label htmlFor='image-seed'>随机种子</Label>
            <Input
              id='image-seed'
              inputMode='numeric'
              placeholder={`0–${maxSeed}，留空随机`}
              value={draft.seed ?? ''}
              onChange={(event) => onChange({ seed: event.target.value })}
            />
          </div>
        )}
        {config.promptExtend && (
          <div className='flex flex-col gap-2'>
            <Label htmlFor='image-extend'>提示词改写</Label>
            <Select
              items={extendItems}
              value={promptExtend === undefined ? 'default' : promptExtend ? 'on' : 'off'}
              onValueChange={(value) =>
                onChange({ promptExtend: value === 'default' ? undefined : value === 'on' })
              }
            >
              <SelectTrigger id='image-extend' className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {Object.entries(extendItems).map(([key, label]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </details>
  )
}
