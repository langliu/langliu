import { useEffect, useRef, useState } from 'react'

export function useSearchShortcuts() {
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')

  // 支持 `/` 或 `⌘K` 快速聚焦搜索，`Esc` 清空搜索
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target
      const inField =
        target instanceof HTMLElement &&
        Boolean(target.closest('input, textarea, select, [contenteditable]'))

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (!inField && event.key === '/') {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        if (query) {
          setQuery('')
        } else {
          searchRef.current?.blur()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [query])

  return { searchRef, query, setQuery }
}
