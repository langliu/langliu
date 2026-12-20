import { category, navLink, navPin, subcategory } from '@schema'
import { and, asc, count, eq, like, max, or } from 'drizzle-orm'

import type { Database } from '~/lib/db.server'

import type { LinkInput } from './inputs'
import type { NavCategory } from './model'

async function loadCategories(db: Database) {
  const [categories, subcategories] = await Promise.all([
    db
      .select({ id: category.id, name: category.name })
      .from(category)
      .orderBy(asc(category.sortOrder), asc(category.name)),
    db.select().from(subcategory).orderBy(asc(subcategory.sortOrder), asc(subcategory.name)),
  ])
  const byCategory = Map.groupBy(subcategories, (sub) => sub.categoryId)
  return categories.map((cat) => ({
    ...cat,
    subcategories: byCategory.get(cat.id) ?? [],
  }))
}

export async function loadBoard(db: Database, ownerId: string): Promise<NavCategory[]> {
  const [categories, links] = await Promise.all([
    loadCategories(db),
    db
      .select({
        id: navLink.id,
        subcategoryId: navLink.subcategoryId,
        title: navLink.title,
        url: navLink.url,
        description: navLink.description,
        pinnedAt: navPin.pinnedAt,
      })
      .from(navLink)
      .leftJoin(navPin, and(eq(navPin.ownerId, ownerId), eq(navPin.linkId, navLink.id)))
      .orderBy(asc(navLink.sortOrder), asc(navLink.title)),
  ])
  const bySubcategory = Map.groupBy(links, (link) => link.subcategoryId)
  return categories.map(({ subcategories, ...cat }) => ({
    ...cat,
    subcategories: subcategories.map(({ id, name }) => ({
      id,
      name,
      links: bySubcategory.get(id) ?? [],
    })),
  }))
}

export async function categoryCounts(db: Database) {
  const [categories, counts] = await Promise.all([
    loadCategories(db),
    db
      .select({ id: navLink.subcategoryId, total: count() })
      .from(navLink)
      .groupBy(navLink.subcategoryId),
  ])
  const totals = new Map(counts.map(({ id, total }) => [id, total]))
  return categories.map(({ name, subcategories }) => ({
    name,
    subcategories: subcategories.map((sub) => ({ name: sub.name, links: totals.get(sub.id) ?? 0 })),
  }))
}

export function findLinks(
  db: Database,
  filter: {
    query?: string
    category?: string
    subcategory?: string
    limit: number
  },
) {
  const pattern = filter.query ? `%${filter.query.replace(/[%_]/g, ' ')}%` : undefined
  return db
    .select({
      title: navLink.title,
      url: navLink.url,
      description: navLink.description,
      subcategory: subcategory.name,
      category: category.name,
    })
    .from(navLink)
    .innerJoin(subcategory, eq(navLink.subcategoryId, subcategory.id))
    .innerJoin(category, eq(subcategory.categoryId, category.id))
    .where(
      and(
        filter.category ? eq(category.name, filter.category) : undefined,
        filter.subcategory ? eq(subcategory.name, filter.subcategory) : undefined,
        pattern
          ? or(
              like(navLink.title, pattern),
              like(navLink.url, pattern),
              like(navLink.description, pattern),
            )
          : undefined,
      ),
    )
    .orderBy(
      ...(pattern
        ? [asc(navLink.title)]
        : [asc(category.sortOrder), asc(subcategory.sortOrder), asc(navLink.sortOrder)]),
    )
    .limit(filter.limit)
}

function nextOrder(highest: number | null) {
  return Math.max(-1, highest ?? -1) + 1
}

export async function insertCategory(db: Database, name: string) {
  const [row] = await db.select({ highest: max(category.sortOrder) }).from(category)
  const id = crypto.randomUUID()
  await db
    .insert(category)
    .values({ id, name, sortOrder: nextOrder(row.highest), createdAt: new Date() })
  return id
}

export async function insertSubcategory(db: Database, categoryId: string, name: string) {
  const [parent] = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.id, categoryId))
  if (!parent) throw new Error('分类不存在')
  const [row] = await db
    .select({ highest: max(subcategory.sortOrder) })
    .from(subcategory)
    .where(eq(subcategory.categoryId, categoryId))
  const id = crypto.randomUUID()
  await db.insert(subcategory).values({ id, categoryId, name, sortOrder: nextOrder(row.highest) })
  return id
}

// MCP 允许按名称收藏；网页明确提供小分类 ID，不走自动创建。
async function ensureSubcategory(db: Database, categoryName: string, name: string) {
  const [cat] = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.name, categoryName))
    .limit(1)
  const categoryId = cat?.id ?? (await insertCategory(db, categoryName))
  const [sub] = await db
    .select({ id: subcategory.id })
    .from(subcategory)
    .where(and(eq(subcategory.categoryId, categoryId), eq(subcategory.name, name)))
    .limit(1)
  return sub?.id ?? insertSubcategory(db, categoryId, name)
}

async function requireSubcategory(db: Database, id: string) {
  const [parent] = await db
    .select({ id: subcategory.id })
    .from(subcategory)
    .where(eq(subcategory.id, id))
  if (!parent) throw new Error('小分类不存在')
  return parent.id
}

type NamedLink = Omit<LinkInput, 'subcategoryId'> & { category: string; subcategory: string }

export async function insertLink(db: Database, data: LinkInput | NamedLink) {
  const subcategoryId =
    'subcategoryId' in data
      ? await requireSubcategory(db, data.subcategoryId)
      : await ensureSubcategory(db, data.category, data.subcategory)
  const [row] = await db
    .select({ highest: max(navLink.sortOrder) })
    .from(navLink)
    .where(eq(navLink.subcategoryId, subcategoryId))
  await db.insert(navLink).values({
    id: crypto.randomUUID(),
    subcategoryId,
    title: data.title,
    url: data.url,
    description: data.description || null,
    sortOrder: nextOrder(row.highest),
  })
}

export async function editLink(db: Database, id: string, data: LinkInput) {
  await requireSubcategory(db, data.subcategoryId)
  await db
    .update(navLink)
    .set({ ...data, description: data.description || null })
    .where(eq(navLink.id, id))
}

export async function removeLink(db: Database, id: string) {
  await db.delete(navLink).where(eq(navLink.id, id))
}
