import { useServerFn } from '@tanstack/react-start'
import { useState } from 'react'

import { toast } from '~/components/ui/toast'

import { buildEpub } from './epub-export'
import { exportChapters, getBook } from './functions'

export function useEpubDownload() {
  const loadBook = useServerFn(getBook)
  const loadChapters = useServerFn(exportChapters)
  const [downloading, setDownloading] = useState(false)

  async function download(bookId: string) {
    setDownloading(true)
    const notice = toast.add({ title: '正在打包 EPUB…', type: 'loading', timeout: 0 })
    try {
      const book = await loadBook({ data: { id: bookId } })
      const { bytes, missing } = await buildEpub(book, (ids) =>
        loadChapters({ data: { bookId, ids } }),
      )
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/epub+zip' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `${book.name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')}.epub`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      if (missing) {
        toast.add({ type: 'warning', title: `已生成 EPUB，${missing} 张图片无法嵌入` })
      }
    } catch (error) {
      toast.add({
        type: 'error',
        title: 'EPUB 下载失败',
        description: error instanceof Error ? error.message : '请稍后重试',
      })
    } finally {
      toast.close(notice)
      setDownloading(false)
    }
  }

  return { download, downloading }
}
