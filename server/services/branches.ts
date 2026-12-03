import 'server-only'
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm'
import { cacheLife, cacheTag } from 'next/cache'
import { db, type DbOrTx } from '@/server/db/client'
import { branchClosures, branchOpeningHours, branches } from '@/server/db/schema/branches'
import { isOpenAt, localParts, type OpeningSlot } from '@/server/lib/time'

export type BranchContext = {
  id: number
  slug: string
  name: string
  phone: string
  line1: string
  line2: string | null
  city: string
  postcode: string
  isActive: boolean
  acceptsDelivery: boolean
  acceptsCollection: boolean
  acceptingOrders: boolean
  prepTimeMinutes: number
  hours: OpeningSlot[]
  /** Local dates ("YYYY-MM-DD") closed all day, from yesterday to ~2 weeks ahead. */
  closures: string[]
}

const branchColumns = {
  id: branches.id,
  slug: branches.slug,
  name: branches.name,
  phone: branches.phone,
  line1: branches.line1,
  line2: branches.line2,
  city: branches.city,
  postcode: branches.postcode,
  isActive: branches.isActive,
  acceptsDelivery: branches.acceptsDelivery,
  acceptsCollection: branches.acceptsCollection,
  acceptingOrders: branches.acceptingOrders,
  prepTimeMinutes: branches.prepTimeMinutes,
}

function closureWindow(now: Date) {
  const today = localParts(now).date
  const from = new Date(`${today}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - 1)
  const to = new Date(`${today}T00:00:00Z`)
  to.setUTCDate(to.getUTCDate() + 15)
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}

async function hydrate(conn: DbOrTx, rows: Omit<BranchContext, 'hours' | 'closures'>[], now: Date): Promise<BranchContext[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const { from, to } = closureWindow(now)
  const [hours, closures] = await Promise.all([
    conn
      .select({ branchId: branchOpeningHours.branchId, dayOfWeek: branchOpeningHours.dayOfWeek, opensAt: branchOpeningHours.opensAt, closesAt: branchOpeningHours.closesAt })
      .from(branchOpeningHours)
      .where(inArray(branchOpeningHours.branchId, ids))
      .orderBy(asc(branchOpeningHours.dayOfWeek), asc(branchOpeningHours.opensAt)),
    conn
      .select({ branchId: branchClosures.branchId, date: branchClosures.date })
      .from(branchClosures)
      .where(and(inArray(branchClosures.branchId, ids), gte(branchClosures.date, from), lte(branchClosures.date, to))),
  ])
  return rows.map((r) => ({
    ...r,
    hours: hours.filter((h) => h.branchId === r.id).map(({ branchId: _b, ...slot }) => slot),
    closures: closures.filter((c) => c.branchId === r.id).map((c) => c.date),
  }))
}

/** Fresh (uncached) branch state — used on the checkout path. */
export async function loadBranch(conn: DbOrTx, where: { id: number } | { slug: string }, now = new Date()) {
  const rows = await conn
    .select(branchColumns)
    .from(branches)
    .where('id' in where ? eq(branches.id, where.id) : eq(branches.slug, where.slug))
    .limit(1)
  const [ctx] = await hydrate(conn, rows, now)
  return ctx ?? null
}

export function isBranchOpen(branch: Pick<BranchContext, 'hours' | 'closures'>, at: Date) {
  return isOpenAt(branch.hours, branch.closures, at)
}

/** Public branch list (cached; "open now" is computed per request by the caller). */
export async function listActiveBranches(): Promise<BranchContext[]> {
  'use cache'
  cacheTag('branches')
  cacheLife('hours')
  const rows = await db().select(branchColumns).from(branches).where(eq(branches.isActive, true)).orderBy(asc(branches.name))
  return hydrate(db(), rows, new Date())
}
