export const sections = {
  tasks: '今日任务',
  reading: '继续阅读',
  rss: '未读订阅',
  sites: '常用站点',
  images: '最近创作',
}
export type Section = keyof typeof sections
export type Layout = { order: Section[]; hidden: Section[]; navHome: boolean }
const keys = Object.keys(sections) as Section[]
export function parseLayout(value: unknown, navHome: boolean): Layout {
  const raw = value && typeof value === 'object' ? value : {}
  const valid = (items: unknown) =>
    Array.isArray(items) ? items.filter((s): s is Section => keys.includes(s)) : []
  const order = [...new Set([...valid('order' in raw && raw.order), ...keys])]
  const hidden = [...new Set(valid('hidden' in raw && raw.hidden))].slice(0, keys.length - 1)
  return { order, hidden, navHome }
}
export function readLayout(ownerId: string, navHome: boolean) {
  try {
    return parseLayout(JSON.parse(localStorage.getItem(`dashboard:${ownerId}`) ?? 'null'), navHome)
  } catch {
    return parseLayout(null, navHome)
  }
}
export function saveLayout(ownerId: string, layout: Layout) {
  const { navHome, ...preferences } = layout
  localStorage.setItem(`dashboard:${ownerId}`, JSON.stringify(preferences))
  // Let the server choose the landing page before rendering the sidebar.
  document.cookie = `nav-home-${ownerId}=1; Path=/; SameSite=Lax; Max-Age=${navHome ? 31536000 : 0}`
}
