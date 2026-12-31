import { useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'

import { toast } from '~/components/ui/toast'

import { changeLibrary, type LibraryAction } from './functions'

export function useLibraryChange() {
  const router = useRouter()
  const change = useServerFn(changeLibrary)
  return async (data: LibraryAction) => {
    try {
      await change({ data })
      await router.invalidate()
      return true
    } catch (error) {
      toast.add({ type: 'error', title: error instanceof Error ? error.message : '更新书库失败' })
      return false
    }
  }
}
