import 'server-only'
import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import { cacheLife, cacheTag } from 'next/cache'
import { db, type DbOrTx } from '@/server/db/client'
import { branches } from '@/server/db/schema/branches'
import {
  branchProductOverrides,
  categories,
  modifierGroups,
  modifiers,
  productAllergens,
  productModifierGroups,
  products,
  type Allergen,
} from '@/server/db/schema/menu'
import type { CatalogGroup, CatalogProduct } from './pricing'
import { ratingsByProduct } from './reviews'

export type MenuModifier = { id: number; name: string; priceDeltaPence: number }
export type MenuModifierGroup = { id: number; name: string; minSelect: number; maxSelect: number; modifiers: MenuModifier[] }
export type MenuProduct = {
  id: number
  slug: string
  name: string
  description: string
  pricePence: number
  imageUrl: string | null
  tag: string | null
  calories: number | null
  isAvailable: boolean
  allergens: Allergen[]
  modifierGroups: MenuModifierGroup[]
  /** Customer rating (null until someone rates it). */
  rating: { avg: number; count: number } | null
}
export type MenuCategory = { id: number; slug: string; name: string; products: MenuProduct[] }
export type Menu = { branch: { id: number; slug: string; name: string }; categories: MenuCategory[] }

/**
 * Modifier groups for a set of products: 2 queries regardless of product count.
 */
async function loadModifierGroups(conn: DbOrTx, productIds: number[]) {
  const byProduct = new Map<number, CatalogGroup[]>()
  if (productIds.length === 0) return byProduct
  const links = await conn
    .select({
      productId: productModifierGroups.productId,
      sortOrder: productModifierGroups.sortOrder,
      id: modifierGroups.id,
      name: modifierGroups.name,
      minSelect: modifierGroups.minSelect,
      maxSelect: modifierGroups.maxSelect,
    })
    .from(productModifierGroups)
    .innerJoin(modifierGroups, eq(modifierGroups.id, productModifierGroups.groupId))
    .where(and(inArray(productModifierGroups.productId, productIds), isNull(modifierGroups.deletedAt)))
    .orderBy(asc(productModifierGroups.sortOrder), asc(modifierGroups.id))

  const groupIds = [...new Set(links.map((l) => l.id))]
  const mods = groupIds.length
    ? await conn
        .select({ id: modifiers.id, groupId: modifiers.groupId, name: modifiers.name, priceDeltaPence: modifiers.priceDeltaPence })
        .from(modifiers)
        .where(and(inArray(modifiers.groupId, groupIds), eq(modifiers.isActive, true)))
        .orderBy(asc(modifiers.sortOrder), asc(modifiers.id))
    : []

  for (const l of links) {
    const group: CatalogGroup = {
      id: l.id,
      name: l.name,
      minSelect: l.minSelect,
      maxSelect: l.maxSelect,
      modifiers: mods.filter((m) => m.groupId === l.id).map(({ groupId: _g, ...m }) => m),
    }
    const list = byProduct.get(l.productId) ?? []
    list.push(group)
    byProduct.set(l.productId, list)
  }
  return byProduct
}

async function soldOutAt(conn: DbOrTx, branchId: number, productIds: number[]) {
  if (productIds.length === 0) return new Set<number>()
  const rows = await conn
    .select({ productId: branchProductOverrides.productId })
    .from(branchProductOverrides)
    .where(
      and(
        eq(branchProductOverrides.branchId, branchId),
        inArray(branchProductOverrides.productId, productIds),
        eq(branchProductOverrides.isAvailable, false),
      ),
    )
  return new Set(rows.map((r) => r.productId))
}

/**
 * Full public menu for a branch. Cached and tagged 'menu'; every admin menu
 * change invalidates it. A fixed 6 queries no matter how big the menu is.
 */
export async function getMenu(branchSlug: string): Promise<Menu | null> {
  'use cache'
  cacheTag('menu')
  cacheLife('hours')

  const conn = db()
  const [branch] = await conn
    .select({ id: branches.id, slug: branches.slug, name: branches.name })
    .from(branches)
    .where(and(eq(branches.slug, branchSlug), eq(branches.isActive, true)))
    .limit(1)
  if (!branch) return null

  const [cats, prods] = await Promise.all([
    conn
      .select({ id: categories.id, slug: categories.slug, name: categories.name })
      .from(categories)
      .where(and(eq(categories.isActive, true), isNull(categories.deletedAt)))
      .orderBy(asc(categories.sortOrder), asc(categories.id)),
    conn
      .select({
        id: products.id,
        categoryId: products.categoryId,
        slug: products.slug,
        name: products.name,
        description: products.description,
        pricePence: products.pricePence,
        imageUrl: products.imageUrl,
        tag: products.tag,
        calories: products.calories,
      })
      .from(products)
      .where(and(eq(products.isActive, true), isNull(products.deletedAt)))
      .orderBy(asc(products.sortOrder), asc(products.id)),
  ])

  const ids = prods.map((p) => p.id)
  const [allergens, groups, soldOut, ratings] = await Promise.all([
    ids.length
      ? conn.select().from(productAllergens).where(inArray(productAllergens.productId, ids))
      : Promise.resolve([] as { productId: number; allergen: Allergen }[]),
    loadModifierGroups(conn, ids),
    soldOutAt(conn, branch.id, ids),
    ratingsByProduct(conn, ids),
  ])

  return {
    branch,
    categories: cats
      .map((c) => ({
        ...c,
        products: prods
          .filter((p) => p.categoryId === c.id)
          .map(({ categoryId: _c, ...p }) => ({
            ...p,
            isAvailable: !soldOut.has(p.id),
            allergens: allergens.filter((a) => a.productId === p.id).map((a) => a.allergen),
            modifierGroups: groups.get(p.id) ?? [],
            rating: ratings.get(p.id) ?? null,
          })),
      }))
      .filter((c) => c.products.length > 0),
  }
}

/**
 * Fresh (uncached) catalogue for exactly the products in a cart — used to
 * price checkout, so a price or availability change is never missed.
 */
export async function loadCatalog(conn: DbOrTx, branchId: number, productIds: number[]): Promise<Map<number, CatalogProduct>> {
  const unique = [...new Set(productIds)]
  const catalog = new Map<number, CatalogProduct>()
  if (unique.length === 0) return catalog
  const rows = await conn
    .select({
      id: products.id,
      name: products.name,
      pricePence: products.pricePence,
      isActive: products.isActive,
      deletedAt: products.deletedAt,
      categoryActive: categories.isActive,
      categoryDeletedAt: categories.deletedAt,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(inArray(products.id, unique))
  const [groups, soldOut] = await Promise.all([loadModifierGroups(conn, unique), soldOutAt(conn, branchId, unique)])
  for (const r of rows) {
    catalog.set(r.id, {
      id: r.id,
      name: r.name,
      pricePence: r.pricePence,
      isAvailable: r.isActive && !r.deletedAt && r.categoryActive && !r.categoryDeletedAt && !soldOut.has(r.id),
      modifierGroups: groups.get(r.id) ?? [],
    })
  }
  return catalog
}
