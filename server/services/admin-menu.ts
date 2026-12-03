import 'server-only'
import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import { revalidateTag } from 'next/cache'
import type { z } from 'zod'
import { db, isDuplicateKey, type Tx } from '@/server/db/client'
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
import type { CurrentUser } from '@/server/auth/session'
import { requireBranchAccess } from '@/server/auth/session'
import { AppError, conflict, notFound } from '@/server/lib/errors'
import type * as v from '@/server/validation/admin'
import { audit } from './audit'

/** Menu changes must show up on the site straight away. */
const invalidateMenu = () => revalidateTag('menu', { expire: 0 })

type Meta = { actor: CurrentUser; ip: string | null }

function rethrowSlug(err: unknown): never {
  if (isDuplicateKey(err, 'slug')) throw conflict('That slug is already in use')
  throw err
}

// ── Categories ─────────────────────────────────────────────────────────

export function listCategories() {
  return db().select().from(categories).where(isNull(categories.deletedAt)).orderBy(asc(categories.sortOrder), asc(categories.id))
}

export async function createCategory(input: z.output<typeof v.categoryCreate>, m: Meta) {
  try {
    const id = await db().transaction(async (tx) => {
      const [{ id }] = await tx.insert(categories).values(input).$returningId()
      await audit(tx, { actorUserId: m.actor.id, action: 'category.create', entityType: 'category', entityId: id, meta: input, ip: m.ip })
      return id
    })
    invalidateMenu()
    return (await db().select().from(categories).where(eq(categories.id, id)))[0]
  } catch (err) {
    rethrowSlug(err)
  }
}

export async function updateCategory(id: number, input: z.output<typeof v.categoryUpdate>, m: Meta) {
  try {
    await db().transaction(async (tx) => {
      const [row] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, id), isNull(categories.deletedAt)))
      if (!row) throw notFound('Category')
      if (Object.keys(input).length) await tx.update(categories).set(input).where(eq(categories.id, id))
      await audit(tx, { actorUserId: m.actor.id, action: 'category.update', entityType: 'category', entityId: id, meta: input, ip: m.ip })
    })
  } catch (err) {
    rethrowSlug(err)
  }
  invalidateMenu()
  return (await db().select().from(categories).where(eq(categories.id, id)))[0]
}

export async function deleteCategory(id: number, m: Meta) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select().from(categories).where(and(eq(categories.id, id), isNull(categories.deletedAt)))
    if (!row) throw notFound('Category')
    const [live] = await tx.select({ id: products.id }).from(products).where(and(eq(products.categoryId, id), isNull(products.deletedAt))).limit(1)
    if (live) throw conflict('Move or delete the products in this category first')
    // Soft delete; free the slug for reuse.
    await tx.update(categories).set({ deletedAt: new Date(), isActive: false, slug: `${row.slug}--deleted-${id}`.slice(0, 80) }).where(eq(categories.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'category.delete', entityType: 'category', entityId: id, ip: m.ip })
  })
  invalidateMenu()
}

// ── Products ───────────────────────────────────────────────────────────

async function setProductRelations(tx: Tx, productId: number, allergens?: Allergen[], groupIds?: number[]) {
  if (allergens) {
    await tx.delete(productAllergens).where(eq(productAllergens.productId, productId))
    const unique = [...new Set(allergens)]
    if (unique.length) await tx.insert(productAllergens).values(unique.map((allergen) => ({ productId, allergen })))
  }
  if (groupIds) {
    const unique = [...new Set(groupIds)]
    if (unique.length) {
      const found = await tx.select({ id: modifierGroups.id }).from(modifierGroups).where(and(inArray(modifierGroups.id, unique), isNull(modifierGroups.deletedAt)))
      if (found.length !== unique.length) throw new AppError('VALIDATION', 'Unknown modifier group', { fields: { modifierGroupIds: ['One or more groups do not exist'] } })
    }
    await tx.delete(productModifierGroups).where(eq(productModifierGroups.productId, productId))
    if (unique.length) await tx.insert(productModifierGroups).values(unique.map((groupId, i) => ({ productId, groupId, sortOrder: i })))
  }
}

async function assertCategory(tx: Tx, categoryId: number) {
  const [c] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, categoryId), isNull(categories.deletedAt)))
  if (!c) throw new AppError('VALIDATION', 'Unknown category', { fields: { categoryId: ['Category does not exist'] } })
}

export async function getProductAdmin(id: number) {
  const [p] = await db().select().from(products).where(and(eq(products.id, id), isNull(products.deletedAt)))
  if (!p) throw notFound('Product')
  const [allergens, groups] = await Promise.all([
    db().select({ allergen: productAllergens.allergen }).from(productAllergens).where(eq(productAllergens.productId, id)),
    db().select({ groupId: productModifierGroups.groupId }).from(productModifierGroups).where(eq(productModifierGroups.productId, id)).orderBy(asc(productModifierGroups.sortOrder)),
  ])
  return { ...p, allergens: allergens.map((a) => a.allergen), modifierGroupIds: groups.map((g) => g.groupId) }
}

export function listProductsAdmin(categoryId?: number) {
  return db()
    .select()
    .from(products)
    .where(and(isNull(products.deletedAt), categoryId ? eq(products.categoryId, categoryId) : undefined))
    .orderBy(asc(products.categoryId), asc(products.sortOrder), asc(products.id))
}

export async function createProduct(input: z.output<typeof v.productCreate>, m: Meta) {
  const { allergens, modifierGroupIds, ...data } = input
  let id: number
  try {
    id = await db().transaction(async (tx) => {
      await assertCategory(tx, data.categoryId)
      const [{ id }] = await tx.insert(products).values(data).$returningId()
      await setProductRelations(tx, id, allergens, modifierGroupIds)
      await audit(tx, { actorUserId: m.actor.id, action: 'product.create', entityType: 'product', entityId: id, meta: input, ip: m.ip })
      return id
    })
  } catch (err) {
    rethrowSlug(err)
  }
  invalidateMenu()
  return getProductAdmin(id)
}

export async function updateProduct(id: number, input: z.output<typeof v.productUpdate>, m: Meta) {
  const { allergens, modifierGroupIds, ...data } = input
  try {
    await db().transaction(async (tx) => {
      const [before] = await tx.select({ pricePence: products.pricePence }).from(products).where(and(eq(products.id, id), isNull(products.deletedAt)))
      if (!before) throw notFound('Product')
      if (data.categoryId) await assertCategory(tx, data.categoryId)
      if (Object.keys(data).length) await tx.update(products).set(data).where(eq(products.id, id))
      await setProductRelations(tx, id, allergens, modifierGroupIds)
      await audit(tx, {
        actorUserId: m.actor.id,
        action: data.pricePence !== undefined && data.pricePence !== before.pricePence ? 'product.price_change' : 'product.update',
        entityType: 'product',
        entityId: id,
        meta: { ...input, previousPricePence: before.pricePence },
        ip: m.ip,
      })
    })
  } catch (err) {
    rethrowSlug(err)
  }
  invalidateMenu()
  return getProductAdmin(id)
}

export async function deleteProduct(id: number, m: Meta) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select({ slug: products.slug }).from(products).where(and(eq(products.id, id), isNull(products.deletedAt)))
    if (!row) throw notFound('Product')
    // Soft delete: past orders still reference it.
    await tx.update(products).set({ deletedAt: new Date(), isActive: false, slug: `${row.slug}--deleted-${id}`.slice(0, 80) }).where(eq(products.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'product.delete', entityType: 'product', entityId: id, ip: m.ip })
  })
  invalidateMenu()
}

// ── Modifier groups & modifiers ────────────────────────────────────────

export async function listModifierGroups() {
  const groups = await db().select().from(modifierGroups).where(isNull(modifierGroups.deletedAt)).orderBy(asc(modifierGroups.id))
  const mods = groups.length
    ? await db().select().from(modifiers).where(inArray(modifiers.groupId, groups.map((g) => g.id))).orderBy(asc(modifiers.sortOrder), asc(modifiers.id))
    : []
  return groups.map((g) => ({ ...g, modifiers: mods.filter((x) => x.groupId === g.id) }))
}

export async function createModifierGroup(input: z.output<typeof v.modifierGroupCreate>, m: Meta) {
  const id = await db().transaction(async (tx) => {
    const [{ id }] = await tx.insert(modifierGroups).values(input).$returningId()
    await audit(tx, { actorUserId: m.actor.id, action: 'modifier_group.create', entityType: 'modifier_group', entityId: id, meta: input, ip: m.ip })
    return id
  })
  return (await db().select().from(modifierGroups).where(eq(modifierGroups.id, id)))[0]
}

export async function updateModifierGroup(id: number, input: z.output<typeof v.modifierGroupUpdate>, m: Meta) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select().from(modifierGroups).where(and(eq(modifierGroups.id, id), isNull(modifierGroups.deletedAt)))
    if (!row) throw notFound('Modifier group')
    const next = { ...row, ...input }
    if (next.minSelect > next.maxSelect) throw new AppError('VALIDATION', 'Min must not exceed max', { fields: { minSelect: ['Min must not exceed max'] } })
    if (Object.keys(input).length) await tx.update(modifierGroups).set(input).where(eq(modifierGroups.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'modifier_group.update', entityType: 'modifier_group', entityId: id, meta: input, ip: m.ip })
  })
  invalidateMenu()
  return (await db().select().from(modifierGroups).where(eq(modifierGroups.id, id)))[0]
}

export async function deleteModifierGroup(id: number, m: Meta) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select({ id: modifierGroups.id }).from(modifierGroups).where(and(eq(modifierGroups.id, id), isNull(modifierGroups.deletedAt)))
    if (!row) throw notFound('Modifier group')
    await tx.delete(productModifierGroups).where(eq(productModifierGroups.groupId, id))
    await tx.update(modifierGroups).set({ deletedAt: new Date() }).where(eq(modifierGroups.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'modifier_group.delete', entityType: 'modifier_group', entityId: id, ip: m.ip })
  })
  invalidateMenu()
}

export async function createModifier(input: z.output<typeof v.modifierCreate>, m: Meta) {
  const id = await db().transaction(async (tx) => {
    const [g] = await tx.select({ id: modifierGroups.id }).from(modifierGroups).where(and(eq(modifierGroups.id, input.groupId), isNull(modifierGroups.deletedAt)))
    if (!g) throw new AppError('VALIDATION', 'Unknown modifier group', { fields: { groupId: ['Group does not exist'] } })
    const [{ id }] = await tx.insert(modifiers).values(input).$returningId()
    await audit(tx, { actorUserId: m.actor.id, action: 'modifier.create', entityType: 'modifier', entityId: id, meta: input, ip: m.ip })
    return id
  })
  invalidateMenu()
  return (await db().select().from(modifiers).where(eq(modifiers.id, id)))[0]
}

export async function updateModifier(id: number, input: z.output<typeof v.modifierUpdate>, m: Meta) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select({ id: modifiers.id }).from(modifiers).where(eq(modifiers.id, id))
    if (!row) throw notFound('Modifier')
    if (Object.keys(input).length) await tx.update(modifiers).set(input).where(eq(modifiers.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'modifier.update', entityType: 'modifier', entityId: id, meta: input, ip: m.ip })
  })
  invalidateMenu()
  return (await db().select().from(modifiers).where(eq(modifiers.id, id)))[0]
}

export async function deleteModifier(id: number, m: Meta) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select({ id: modifiers.id }).from(modifiers).where(eq(modifiers.id, id))
    if (!row) throw notFound('Modifier')
    // Hard delete is safe: order lines keep a name/price snapshot.
    await tx.delete(modifiers).where(eq(modifiers.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'modifier.delete', entityType: 'modifier', entityId: id, ip: m.ip })
  })
  invalidateMenu()
}

// ── Drag-and-drop ordering ─────────────────────────────────────────────

/** Set sort_order = position in `ids`. All ids must exist (and, for products, belong to the category). */
export async function reorderCategories(ids: number[], m: Meta) {
  const unique = [...new Set(ids)]
  await db().transaction(async (tx) => {
    const found = await tx.select({ id: categories.id }).from(categories).where(and(inArray(categories.id, unique), isNull(categories.deletedAt)))
    if (found.length !== unique.length) throw new AppError('VALIDATION', 'Unknown category in list')
    for (const [i, id] of unique.entries()) await tx.update(categories).set({ sortOrder: i }).where(eq(categories.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'category.reorder', entityType: 'category', entityId: 'all', meta: { ids: unique }, ip: m.ip })
  })
  invalidateMenu()
  return listCategories()
}

export async function reorderProducts(categoryId: number, ids: number[], m: Meta) {
  const unique = [...new Set(ids)]
  await db().transaction(async (tx) => {
    const found = await tx
      .select({ id: products.id })
      .from(products)
      .where(and(inArray(products.id, unique), eq(products.categoryId, categoryId), isNull(products.deletedAt)))
    if (found.length !== unique.length) throw new AppError('VALIDATION', 'Every product must exist and belong to this category')
    for (const [i, id] of unique.entries()) await tx.update(products).set({ sortOrder: i }).where(eq(products.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: 'product.reorder', entityType: 'category', entityId: categoryId, meta: { ids: unique }, ip: m.ip })
  })
  invalidateMenu()
  return listProductsAdmin(categoryId)
}

/** Every live product with its availability at a branch — the staff "sold out" screen. */
export async function listBranchAvailability(actor: CurrentUser, branchId: number) {
  await requireBranchAccess(actor, branchId)
  const [rows, overrides] = await Promise.all([
    db()
      .select({ id: products.id, name: products.name, categoryId: products.categoryId, categoryName: categories.name, imageUrl: products.imageUrl, isActive: products.isActive })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(isNull(products.deletedAt))
      .orderBy(asc(categories.sortOrder), asc(products.sortOrder), asc(products.id)),
    db().select({ productId: branchProductOverrides.productId, isAvailable: branchProductOverrides.isAvailable, updatedAt: branchProductOverrides.updatedAt }).from(branchProductOverrides).where(eq(branchProductOverrides.branchId, branchId)),
  ])
  const byId = new Map(overrides.map((o) => [o.productId, o]))
  return rows.map((p) => ({ ...p, isAvailable: byId.get(p.id)?.isAvailable ?? true, changedAt: byId.get(p.id)?.updatedAt ?? null }))
}

// ── Sold-out toggle (staff) ────────────────────────────────────────────

export async function setProductAvailability(branchId: number, input: z.output<typeof v.availabilitySchema>, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  await db().transaction(async (tx) => {
    const [p] = await tx.select({ id: products.id }).from(products).where(and(eq(products.id, input.productId), isNull(products.deletedAt)))
    if (!p) throw notFound('Product')
    await tx
      .insert(branchProductOverrides)
      .values({ branchId, productId: input.productId, isAvailable: input.isAvailable })
      .onDuplicateKeyUpdate({ set: { isAvailable: input.isAvailable } })
    await audit(tx, { actorUserId: m.actor.id, action: input.isAvailable ? 'product.back_in_stock' : 'product.sold_out', entityType: 'product', entityId: input.productId, meta: { branchId }, ip: m.ip })
  })
  invalidateMenu()
  return { branchId, ...input }
}
