import type { NavCategory } from './model'

export const siteLimit = 6
export const visitWindow = 90

export function frequentSites(board: NavCategory[], scores: { linkId: string; score: number }[]) {
  const points = new Map(scores.map(({ linkId, score }) => [linkId, score]))
  return board
    .flatMap((cat) => cat.subcategories.flatMap((sub) => sub.links))
    .filter((link) => /^https?:\/\//i.test(link.url))
    .sort(
      (a, b) =>
        (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0) || (points.get(b.id) ?? 0) - (points.get(a.id) ?? 0),
    )
    .slice(0, siteLimit)
}
