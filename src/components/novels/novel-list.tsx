import { Link, useRouter } from '@tanstack/react-router'
import { BookOpen, FileUp, Plus } from 'lucide-react'
import { useState } from 'react'

import { ClientDate } from '~/components/novels/client-date'
import { ImportSheet } from '~/components/novels/import-sheet'
import { NovelCover } from '~/components/novels/novel-cover'
import { NovelForm } from '~/components/novels/novel-form'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { formatWords, type NovelSummary, novelStatusLabels } from '~/lib/novel-utils'

export function NovelList({ novels }: { novels: NovelSummary[] }) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)

  async function onCreated(id: string) {
    await router.invalidate()
    await router.navigate({ to: '/novels/$novelId', params: { novelId: id } })
  }

  return (
    <div className='mx-auto w-full max-w-6xl flex-1 space-y-4 p-6'>
      <div className='flex items-center justify-between'>
        <h2 className='text-base font-semibold'>书架</h2>
        <div className='flex items-center gap-2'>
          <Button size='sm' variant='outline' onClick={() => setImporting(true)}>
            <FileUp />
            导入书籍
          </Button>
          <Button size='sm' onClick={() => setCreating(true)}>
            <Plus />
            新增小说
          </Button>
        </div>
      </div>

      {novels.length === 0 ? (
        <div className='flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center'>
          <BookOpen className='size-8 text-muted-foreground' />
          <p className='mt-3 text-sm font-medium'>书架还是空的</p>
          <p className='mt-1 text-sm text-muted-foreground'>
            导入一本 TXT 或 EPUB，或者先新增一本空书再慢慢加章节。
          </p>
          <div className='mt-4 flex items-center gap-2'>
            <Button size='sm' onClick={() => setImporting(true)}>
              <FileUp />
              导入书籍
            </Button>
            <Button size='sm' variant='outline' onClick={() => setCreating(true)}>
              <Plus />
              新增小说
            </Button>
          </div>
        </div>
      ) : (
        <div className='grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-5'>
          {novels.map((novel) => (
            <Link
              key={novel.id}
              to='/novels/$novelId'
              params={{ novelId: novel.id }}
              className='group space-y-2'
            >
              <NovelCover
                src={novel.cover}
                name={novel.name}
                className='w-full transition-opacity group-hover:opacity-85'
              />
              <div>
                <span className='block truncate text-sm font-medium'>{novel.name}</span>
                <div className='mt-1 flex items-center gap-2 text-xs text-muted-foreground'>
                  <Badge variant='secondary'>{novelStatusLabels[novel.status]}</Badge>
                  <span className='truncate'>{novel.author ?? '佚名'}</span>
                </div>
                <p className='mt-1 text-xs text-muted-foreground'>
                  {novel.chapterCount} 章 · {formatWords(novel.wordCount)} 字 · 更新于{' '}
                  <ClientDate time={novel.updatedAt} />
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <NovelForm open={creating} onOpenChange={setCreating} novel={null} onSaved={onCreated} />
      <ImportSheet
        open={importing}
        onOpenChange={setImporting}
        novel={null}
        onImported={onCreated}
      />
    </div>
  )
}
