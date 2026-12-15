import { useRouter } from '@tanstack/react-router'
import { FolderPlus, FolderTree, Link2, Loader2 } from 'lucide-react'
import { type FormEvent, useMemo, useState } from 'react'

import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import { Textarea } from '~/components/ui/textarea'
import { toast } from '~/components/ui/toast'
import { cn } from '~/lib/utils'

import { createCategory, createLink, createSubcategory, updateLink } from '../functions'
import type { NavCategory, NavLinkItem } from '../model'

type Kind = 'category' | 'subcategory' | 'link'

const KIND_OPTIONS = [
  { value: 'link' as const, label: '导航地址', icon: Link2 },
  { value: 'subcategory' as const, label: '小分类', icon: FolderTree },
  { value: 'category' as const, label: '大分类', icon: FolderPlus },
] as const

export function AddDrawer({
  open,
  onOpenChange,
  board,
  editingLink,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: NavCategory[]
  editingLink: NavLinkItem | null
}) {
  const router = useRouter()
  const isEditing = editingLink != null
  const [kind, setKind] = useState<Kind>('link')
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState(board[0]?.id ?? '')
  const [subcategoryId, setSubcategoryId] = useState(board[0]?.subcategories[0]?.id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const subcategories = useMemo(
    () =>
      board.flatMap((cat) => cat.subcategories.map((sub) => ({ ...sub, categoryName: cat.name }))),
    [board],
  )

  const resetKey = open ? (editingLink?.id ?? 'new') : null
  const [prevResetKey, setPrevResetKey] = useState<string | null>(null)
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey)
    if (open) {
      setError(null)
      if (editingLink) {
        setKind('link')
        setTitle(editingLink.title)
        setUrl(editingLink.url)
        setDescription(editingLink.description ?? '')
        setSubcategoryId(editingLink.subcategoryId)
      } else {
        setKind(subcategories.length > 0 ? 'link' : board.length > 0 ? 'subcategory' : 'category')
        setName('')
        setTitle('')
        setUrl('')
        setDescription('')
        setCategoryId(board[0]?.id ?? '')
        setSubcategoryId(board[0]?.subcategories[0]?.id ?? '')
      }
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)

    try {
      if (isEditing && editingLink) {
        await updateLink({
          data: {
            id: editingLink.id,
            subcategoryId,
            title,
            url,
            description: description || undefined,
          },
        })
        toast.add({ title: '站点已更新', description: title, type: 'success' })
      } else if (kind === 'category') {
        await createCategory({ data: { name } })
        toast.add({ title: '已新增大分类', description: name, type: 'success' })
      } else if (kind === 'subcategory') {
        await createSubcategory({ data: { categoryId, name } })
        toast.add({ title: '已新增小分类', description: name, type: 'success' })
      } else {
        await createLink({
          data: {
            subcategoryId,
            title,
            url,
            description: description || undefined,
          },
        })
        toast.add({ title: '已新增站点', description: title, type: 'success' })
      }
      onOpenChange(false)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败')
    } finally {
      setPending(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side='right' className='sm:max-w-md'>
        <SheetHeader>
          <SheetTitle>{isEditing ? '编辑站点' : '新增内容'}</SheetTitle>
          <SheetDescription>
            {isEditing
              ? '修改站点名称、地址或所属分类。'
              : '快速写入一条导航地址，或创建新的分类。'}
          </SheetDescription>
        </SheetHeader>
        <form className='flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-2' onSubmit={onSubmit}>
          {isEditing ? null : (
            <div className='space-y-2'>
              <Label className='text-xs text-muted-foreground'>类型</Label>
              <fieldset
                aria-label='新增类型'
                className='grid grid-cols-3 gap-1.5 rounded-xl border border-border/70 bg-muted/40 p-1'
              >
                {KIND_OPTIONS.map((option) => {
                  const active = kind === option.value
                  return (
                    <button
                      key={option.value}
                      type='button'
                      aria-pressed={active}
                      onClick={() => setKind(option.value)}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-150',
                        active
                          ? 'bg-background text-foreground shadow-sm ring-1 ring-border/80'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <option.icon className={cn('size-3.5', active && 'text-brand')} />
                      {option.label}
                    </button>
                  )
                })}
              </fieldset>
            </div>
          )}

          {!isEditing && kind === 'category' ? (
            <div className='animate-fade space-y-2'>
              <Label htmlFor='category-name'>分类名</Label>
              <Input
                id='category-name'
                required
                placeholder='例如：开发工具'
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          ) : null}

          {!isEditing && kind === 'subcategory' ? (
            <div className='animate-fade space-y-4'>
              <div className='space-y-2'>
                <Label>所属大分类</Label>
                <Select
                  value={categoryId}
                  onValueChange={(value) => value && setCategoryId(value)}
                  items={Object.fromEntries(board.map((cat) => [cat.id, cat.name]))}
                >
                  <SelectTrigger className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {board.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label htmlFor='sub-name'>小分类名</Label>
                <Input
                  id='sub-name'
                  required
                  placeholder='例如：文档与参考'
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            </div>
          ) : null}

          {isEditing || kind === 'link' ? (
            <div className='animate-fade space-y-4'>
              <div className='space-y-2'>
                <Label>小分类</Label>
                <Select
                  value={subcategoryId}
                  onValueChange={(value) => value && setSubcategoryId(value)}
                  items={Object.fromEntries(
                    subcategories.map((sub) => [sub.id, `${sub.categoryName} / ${sub.name}`]),
                  )}
                >
                  <SelectTrigger className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {subcategories.map((sub) => (
                      <SelectItem key={sub.id} value={sub.id}>
                        {sub.categoryName} / {sub.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label htmlFor='link-title'>名称</Label>
                <Input
                  id='link-title'
                  required
                  placeholder='站点标题'
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='link-url'>地址</Label>
                <Input
                  id='link-url'
                  type='url'
                  required
                  placeholder='https://example.com'
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='link-desc'>备注</Label>
                <Textarea
                  id='link-desc'
                  rows={3}
                  placeholder='可选，补充一段简介方便日后检索'
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </div>
          ) : null}

          {error ? <p className='text-sm text-destructive'>{error}</p> : null}

          <SheetFooter className='px-0'>
            <Button
              type='submit'
              disabled={pending}
              className='w-full bg-brand text-brand-foreground hover:bg-brand/90'
            >
              {pending ? <Loader2 className='animate-spin' /> : null}
              {pending ? '保存中…' : '保存'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
