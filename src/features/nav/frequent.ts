import type { NavCategory, NavLinkItem } from './model'

export const siteLimit = 6
export const visitWindow = 90

export function frequentSites(board: NavCategory[], scores: { linkId: string; score: number }[]) {
  const points = new Map(scores.map(({ linkId, score }) => [linkId, score]))
  // 只维护前六名，同分时保留原来的导航顺序。
  const best: { link: NavLinkItem; pinned: number; score: number }[] = []
  for (const category of board) {
    for (const sub of category.subcategories) {
      for (const link of sub.links) {
        if (!/^https?:\/\//i.test(link.url)) continue
        const pinned = link.pinnedAt ?? 0
        const score = points.get(link.id) ?? 0
        let i = best.length
        while (i > 0) {
          const prev = best[i - 1]
          if (prev.pinned > pinned || (prev.pinned === pinned && prev.score >= score)) break
          i--
        }
        if (i === siteLimit) continue
        best.splice(i, 0, { link, pinned, score })
        if (best.length > siteLimit) best.pop()
      }
    }
  }
  return best.map(({ link }) => link)
}
