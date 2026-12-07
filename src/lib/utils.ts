import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function countCategoryLinks(cat: {
  subcategories: ReadonlyArray<{ links: ReadonlyArray<unknown> }>
}) {
  return cat.subcategories.reduce((total, sub) => total + sub.links.length, 0)
}
