export type NavLinkItem = {
  id: string
  pinnedAt: number | null
  subcategoryId: string
  title: string
  url: string
  description: string | null
}

type NavSubcategory = {
  id: string
  name: string
  links: NavLinkItem[]
}

export type NavCategory = {
  id: string
  name: string
  subcategories: NavSubcategory[]
}

export function countCategoryLinks(cat: NavCategory) {
  return cat.subcategories.reduce((total, sub) => total + sub.links.length, 0)
}
