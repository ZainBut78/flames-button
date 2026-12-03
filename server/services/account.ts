import 'server-only'
import { and, count, desc, eq, ne } from 'drizzle-orm'
import { db } from '@/server/db/client'
import { addresses, users } from '@/server/db/schema/auth'
import { orders } from '@/server/db/schema/orders'
import type { CurrentUser } from '@/server/auth/session'
import { isStaffRole } from '@/server/auth/permissions'
import { AppError, notFound } from '@/server/lib/errors'
import { parsePostcode } from '@/server/lib/postcode'
import { loadOrderDetail, toCustomerOrder } from './order-views'

const MAX_ADDRESSES = 10

export async function getProfile(user: CurrentUser) {
  const [row] = await db()
    .select({ id: users.id, name: users.name, email: users.email, emailVerified: users.emailVerified, image: users.image, role: users.role, phone: users.phone, marketingOptIn: users.marketingOptIn, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1)
  if (!row) throw notFound('Account')
  return row
}

export async function updateProfile(user: CurrentUser, patch: { name?: string; phone?: string | null; marketingOptIn?: boolean }) {
  if (Object.keys(patch).length) await db().update(users).set(patch).where(eq(users.id, user.id))
  return getProfile(user)
}

// ── Addresses ──────────────────────────────────────────────────────────

type AddressInput = { label?: string | null; line1: string; line2?: string | null; city: string; postcode: string; instructions?: string | null; isDefault?: boolean }

const addressColumns = {
  id: addresses.id,
  label: addresses.label,
  line1: addresses.line1,
  line2: addresses.line2,
  city: addresses.city,
  postcode: addresses.postcode,
  instructions: addresses.instructions,
  isDefault: addresses.isDefault,
}

export function listAddresses(user: CurrentUser) {
  return db().select(addressColumns).from(addresses).where(eq(addresses.userId, user.id)).orderBy(desc(addresses.isDefault), desc(addresses.id))
}

export async function createAddress(user: CurrentUser, input: AddressInput) {
  return db().transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: count() }).from(addresses).where(eq(addresses.userId, user.id))
    if (n >= MAX_ADDRESSES) throw new AppError('VALIDATION', `You can save up to ${MAX_ADDRESSES} addresses`)
    const makeDefault = input.isDefault || n === 0
    if (makeDefault) await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, user.id))
    const [{ id }] = await tx
      .insert(addresses)
      .values({ ...input, postcode: parsePostcode(input.postcode)!.normalised, userId: user.id, isDefault: makeDefault })
      .$returningId()
    const [row] = await tx.select(addressColumns).from(addresses).where(eq(addresses.id, id))
    return row
  })
}

export async function updateAddress(user: CurrentUser, id: number, input: Partial<AddressInput>) {
  return db().transaction(async (tx) => {
    const [existing] = await tx.select({ id: addresses.id }).from(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, user.id))).limit(1)
    if (!existing) throw notFound('Address')
    if (input.isDefault) await tx.update(addresses).set({ isDefault: false }).where(and(eq(addresses.userId, user.id), ne(addresses.id, id)))
    const patch = { ...input, ...(input.postcode ? { postcode: parsePostcode(input.postcode)!.normalised } : {}) }
    if (Object.keys(patch).length) await tx.update(addresses).set(patch).where(eq(addresses.id, id))
    const [row] = await tx.select(addressColumns).from(addresses).where(eq(addresses.id, id))
    return row
  })
}

export async function deleteAddress(user: CurrentUser, id: number) {
  const result = await db().delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, user.id)))
  const header = (Array.isArray(result) ? result[0] : result) as { affectedRows?: number }
  if (!header?.affectedRows) throw notFound('Address')
}

// ── UK GDPR ────────────────────────────────────────────────────────────

/** Right of access: everything we hold about the user, as JSON. */
export async function exportAccountData(user: CurrentUser) {
  const profile = await getProfile(user)
  const addrs = await listAddresses(user)
  const orderIds = await db().select({ id: orders.id }).from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.id))
  const orderList = []
  for (const { id } of orderIds) {
    const o = await loadOrderDetail(db(), eq(orders.id, id))
    if (o) orderList.push({ ...toCustomerOrder(o), customerEmail: o.customerEmail, customerPhone: o.customerPhone })
  }
  return { exportedAt: new Date(), profile, addresses: addrs, orders: orderList }
}

/**
 * Right to erasure. Orders are kept for accounting but anonymised; the user,
 * their sessions, linked accounts and addresses are deleted (FK cascade).
 */
export async function deleteAccount(user: CurrentUser) {
  if (isStaffRole(user.role)) {
    throw new AppError('FORBIDDEN', 'Staff accounts must be demoted to customer by an admin before they can be deleted')
  }
  await db().transaction(async (tx) => {
    await tx
      .update(orders)
      .set({
        userId: null,
        customerName: 'Deleted customer',
        customerEmail: `deleted+${user.id}@invalid.local`,
        customerPhone: '',
        deliveryLine1: null,
        deliveryLine2: null,
        deliveryInstructions: null,
        customerNotes: null,
      })
      .where(eq(orders.userId, user.id))
    await tx.delete(users).where(eq(users.id, user.id))
  })
}
