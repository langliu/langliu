export type Library = {
  collections: { id: string; name: string; bookIds: string[] }[]
  wanted: string[]
  finished: string[]
  percent: Record<string, number>
}

export const shelves = [
  { id: 'all', name: '全部' },
  { id: 'wanted', name: '欲读清单' },
  { id: 'reading', name: '正在阅读' },
  { id: 'finished', name: '已读完' },
] as const

export function currentShelf(library: Library, id?: string) {
  return (
    shelves.find((shelf) => shelf.id === id) ??
    library.collections.find((collection) => collection.id === id) ??
    shelves[0]
  )
}

type Shelf = (typeof shelves)[number] | Library['collections'][number]

export function shelfBookIds(library: Library, shelf: Shelf) {
  if ('bookIds' in shelf) return new Set(shelf.bookIds)
  if (shelf.id === 'all') return null
  if (shelf.id === 'reading') {
    const reading = new Set(Object.keys(library.percent))
    for (const id of library.finished) reading.delete(id)
    return reading
  }
  return new Set(library[shelf.id])
}
