/**
 * Idempotent seed: safe to run any number of times (`pnpm db:seed`).
 *
 * - Branch: Flames Burton, 23 Derby Street, Burton-on-Trent (from the old site's store data).
 * - Opening hours and delivery settings from the old site.
 * - Menu: server/db/data/menu.json (built from the scrape by scripts/build-menu-data.mjs).
 *   Products/categories no longer in that file are soft-deleted, so past orders keep their history.
 * - First admin account from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { and, eq, isNull, notInArray } from 'drizzle-orm'
import { hashPassword } from 'better-auth/crypto'
import { closeDb, db } from './client'
import { accounts, users } from './schema/auth'
import { branchOpeningHours, branches, deliveryZones } from './schema/branches'
import { categories, products } from './schema/menu'

const BRANCH = {
  slug: 'burton',
  name: 'Flames Burton',
  phone: '01283543000',
  email: null as string | null, // ask the client for the shop's email
  line1: '23 Derby Street',
  city: 'Burton-on-Trent',
  postcode: 'DE14 2LA',
  lat: '52.808281',
  lng: '-1.642340',
  prepTimeMinutes: 20, // old site: collection ready in ~20 min
}

// 0 = Mon … 6 = Sun. Every day 16:15 until 03:00, Fri & Sat until 04:00 (old site's hours).
const HOURS = [0, 1, 2, 3, 6]
  .map((d) => ({ dayOfWeek: d, opensAt: '16:15:00', closesAt: '03:00:00' }))
  .concat([4, 5].map((d) => ({ dayOfWeek: d, opensAt: '16:15:00', closesAt: '04:00:00' })))

// Old site: £2 delivery, £9 minimum, ~60 min. Postcode districts are a best guess for a
// 6-mile radius around DE14 — confirm with the client and adjust in the admin panel.
const ZONES = ['DE13', 'DE14', 'DE15'].map((postcodePrefix) => ({ postcodePrefix, feePence: 200, minOrderPence: 900, etaMinutes: 40 }))

type MenuData = {
  categories: {
    slug: string
    name: string
    sortOrder: number
    products: { slug: string; name: string; description: string; pricePence: number; imageUrl: string | null; tag: string | null; sortOrder: number }[]
  }[]
}

async function seedBranch() {
  const conn = db()
  // Earlier versions seeded a placeholder "manchester" branch — turn it into the real one.
  await conn.update(branches).set({ slug: BRANCH.slug }).where(eq(branches.slug, 'manchester'))
  await conn.insert(branches).values(BRANCH).onDuplicateKeyUpdate({ set: BRANCH })
  const [b] = await conn.select({ id: branches.id }).from(branches).where(eq(branches.slug, BRANCH.slug))
  await conn.delete(branchOpeningHours).where(eq(branchOpeningHours.branchId, b.id))
  await conn.insert(branchOpeningHours).values(HOURS.map((h) => ({ ...h, branchId: b.id })))
  await conn.delete(deliveryZones).where(and(eq(deliveryZones.branchId, b.id), notInArray(deliveryZones.postcodePrefix, ZONES.map((z) => z.postcodePrefix))))
  for (const z of ZONES) {
    await conn
      .insert(deliveryZones)
      .values({ ...z, branchId: b.id })
      .onDuplicateKeyUpdate({ set: { feePence: z.feePence, minOrderPence: z.minOrderPence, etaMinutes: z.etaMinutes } })
  }
  return b.id
}

async function seedMenu() {
  const conn = db()
  const data = JSON.parse(readFileSync(path.join(process.cwd(), 'server/db/data/menu.json'), 'utf8')) as MenuData
  const now = new Date()
  const keepCategories: string[] = []
  const keepProducts: string[] = []

  await conn.transaction(async (tx) => {
    for (const c of data.categories) {
      keepCategories.push(c.slug)
      const cat = { slug: c.slug, name: c.name, sortOrder: c.sortOrder, isActive: true, deletedAt: null }
      await tx.insert(categories).values(cat).onDuplicateKeyUpdate({ set: cat })
      const [row] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.slug, c.slug))
      for (const p of c.products) {
        keepProducts.push(p.slug)
        const values = {
          slug: p.slug,
          categoryId: row.id,
          name: p.name,
          description: p.description,
          pricePence: p.pricePence,
          imageUrl: p.imageUrl,
          tag: p.tag,
          sortOrder: p.sortOrder,
          isActive: true,
          deletedAt: null,
        }
        await tx.insert(products).values(values).onDuplicateKeyUpdate({ set: values })
      }
    }
    // Anything not in the menu file is retired (soft delete keeps past orders intact).
    const stale = await tx
      .select({ id: products.id, slug: products.slug })
      .from(products)
      .where(and(isNull(products.deletedAt), notInArray(products.slug, keepProducts)))
    for (const s of stale) {
      await tx.update(products).set({ deletedAt: now, isActive: false, slug: `${s.slug}--deleted-${s.id}`.slice(0, 80) }).where(eq(products.id, s.id))
    }
    const staleCats = await tx
      .select({ id: categories.id, slug: categories.slug })
      .from(categories)
      .where(and(isNull(categories.deletedAt), notInArray(categories.slug, keepCategories)))
    for (const s of staleCats) {
      await tx.update(categories).set({ deletedAt: now, isActive: false, slug: `${s.slug}--deleted-${s.id}`.slice(0, 80) }).where(eq(categories.id, s.id))
    }
    console.log(`• retired ${stale.length} old products and ${staleCats.length} old categories`)
  })
  return { categories: data.categories.length, products: keepProducts.length }
}

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.SEED_ADMIN_PASSWORD
  if (!email || !password) {
    console.log('• SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping admin account')
    return
  }
  if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD must be at least 10 characters')
  const conn = db()
  const [existing] = await conn.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (existing) {
    await conn.update(users).set({ role: 'admin', emailVerified: true, isBanned: false }).where(eq(users.id, existing.id))
    console.log(`• ${email} already exists — ensured role=admin`)
    return
  }
  const id = randomUUID()
  await conn.transaction(async (tx) => {
    await tx.insert(users).values({ id, name: 'Admin', email, emailVerified: true, role: 'admin' })
    // Better Auth stores email/password logins as a "credential" account.
    await tx.insert(accounts).values({ id: randomUUID(), accountId: id, providerId: 'credential', userId: id, password: await hashPassword(password) })
  })
  console.log(`• created admin ${email}`)
}

async function main() {
  const branchId = await seedBranch()
  console.log(`• branch ${BRANCH.slug} (id ${branchId}): ${BRANCH.line1}, ${BRANCH.city} — hours + ${ZONES.length} delivery zones`)
  const menu = await seedMenu()
  console.log(`• menu: ${menu.categories} categories, ${menu.products} products`)
  await seedAdmin()
  console.log('✓ seed complete')
}

main()
  .catch((err) => {
    console.error('✗ seed failed:', err)
    process.exitCode = 1
  })
  .finally(() => closeDb())
