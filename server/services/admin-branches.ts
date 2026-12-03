import 'server-only'
import { and, asc, eq, gte } from 'drizzle-orm'
import { revalidateTag } from 'next/cache'
import type { z } from 'zod'
import { db, isDuplicateKey } from '@/server/db/client'
import { branchClosures, branchOpeningHours, branches, deliveryZones } from '@/server/db/schema/branches'
import type { CurrentUser } from '@/server/auth/session'
import { accessibleBranchIds, requireBranchAccess } from '@/server/auth/session'
import { conflict, notFound } from '@/server/lib/errors'
import { parsePostcode } from '@/server/lib/postcode'
import { localParts } from '@/server/lib/time'
import type * as v from '@/server/validation/admin'
import { audit } from './audit'

type Meta = { actor: CurrentUser; ip: string | null }

const invalidate = () => {
  revalidateTag('branches', { expire: 0 })
  revalidateTag('menu', { expire: 0 })
}

async function assertBranch(id: number) {
  const [b] = await db().select({ id: branches.id }).from(branches).where(eq(branches.id, id))
  if (!b) throw notFound('Branch')
}

export async function listBranchesAdmin(actor: CurrentUser) {
  const ids = await accessibleBranchIds(actor.id, actor.role)
  const rows = await db().select().from(branches).orderBy(asc(branches.name))
  return ids === 'all' ? rows : rows.filter((b) => ids.includes(b.id))
}

export async function createBranch(input: z.output<typeof v.branchCreate>, m: Meta) {
  try {
    const id = await db().transaction(async (tx) => {
      const [{ id }] = await tx.insert(branches).values({ ...input, postcode: parsePostcode(input.postcode)!.normalised }).$returningId()
      await audit(tx, { actorUserId: m.actor.id, action: 'branch.create', entityType: 'branch', entityId: id, meta: input, ip: m.ip })
      return id
    })
    invalidate()
    return (await db().select().from(branches).where(eq(branches.id, id)))[0]
  } catch (err) {
    if (isDuplicateKey(err, 'slug')) throw conflict('That slug is already in use')
    throw err
  }
}

export async function updateBranch(id: number, input: z.output<typeof v.branchUpdate>, m: Meta) {
  await requireBranchAccess(m.actor, id)
  await assertBranch(id)
  try {
    await db().transaction(async (tx) => {
      const patch = { ...input, ...(input.postcode ? { postcode: parsePostcode(input.postcode)!.normalised } : {}) }
      if (Object.keys(patch).length) await tx.update(branches).set(patch).where(eq(branches.id, id))
      await audit(tx, { actorUserId: m.actor.id, action: 'branch.update', entityType: 'branch', entityId: id, meta: input, ip: m.ip })
    })
  } catch (err) {
    if (isDuplicateKey(err, 'slug')) throw conflict('That slug is already in use')
    throw err
  }
  invalidate()
  return (await db().select().from(branches).where(eq(branches.id, id)))[0]
}

/** Staff "pause orders" switch for a busy kitchen. Customers see the branch as not taking orders. */
export async function setAcceptingOrders(id: number, acceptingOrders: boolean, m: Meta) {
  await requireBranchAccess(m.actor, id)
  await assertBranch(id)
  await db().transaction(async (tx) => {
    await tx.update(branches).set({ acceptingOrders }).where(eq(branches.id, id))
    await audit(tx, { actorUserId: m.actor.id, action: acceptingOrders ? 'branch.resume_orders' : 'branch.pause_orders', entityType: 'branch', entityId: id, ip: m.ip })
  })
  invalidate()
  return { branchId: id, acceptingOrders }
}

/** Replace the whole weekly timetable in one go. */
export async function replaceOpeningHours(branchId: number, input: z.output<typeof v.hoursSchema>, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  await assertBranch(branchId)
  await db().transaction(async (tx) => {
    await tx.delete(branchOpeningHours).where(eq(branchOpeningHours.branchId, branchId))
    if (input.slots.length) {
      await tx.insert(branchOpeningHours).values(input.slots.map((s) => ({ branchId, dayOfWeek: s.dayOfWeek, opensAt: `${s.opensAt}:00`, closesAt: `${s.closesAt}:00` })))
    }
    await audit(tx, { actorUserId: m.actor.id, action: 'branch.hours_update', entityType: 'branch', entityId: branchId, meta: input, ip: m.ip })
  })
  invalidate()
  return db().select().from(branchOpeningHours).where(eq(branchOpeningHours.branchId, branchId)).orderBy(asc(branchOpeningHours.dayOfWeek), asc(branchOpeningHours.opensAt))
}

export async function getOpeningHours(actor: CurrentUser, branchId: number) {
  await requireBranchAccess(actor, branchId)
  return db().select().from(branchOpeningHours).where(eq(branchOpeningHours.branchId, branchId)).orderBy(asc(branchOpeningHours.dayOfWeek), asc(branchOpeningHours.opensAt))
}

export async function listClosures(actor: CurrentUser, branchId: number) {
  await requireBranchAccess(actor, branchId)
  const today = localParts(new Date()).date
  return db().select().from(branchClosures).where(and(eq(branchClosures.branchId, branchId), gte(branchClosures.date, today))).orderBy(asc(branchClosures.date))
}

export async function addClosure(branchId: number, input: z.output<typeof v.closureCreate>, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  await assertBranch(branchId)
  try {
    const id = await db().transaction(async (tx) => {
      const [{ id }] = await tx.insert(branchClosures).values({ branchId, date: input.date, reason: input.reason ?? null }).$returningId()
      await audit(tx, { actorUserId: m.actor.id, action: 'branch.closure_add', entityType: 'branch', entityId: branchId, meta: input, ip: m.ip })
      return id
    })
    invalidate()
    return (await db().select().from(branchClosures).where(eq(branchClosures.id, id)))[0]
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('That date is already marked as closed')
    throw err
  }
}

export async function removeClosure(branchId: number, closureId: number, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  await db().transaction(async (tx) => {
    const [row] = await tx.select().from(branchClosures).where(and(eq(branchClosures.id, closureId), eq(branchClosures.branchId, branchId)))
    if (!row) throw notFound('Closure')
    await tx.delete(branchClosures).where(eq(branchClosures.id, closureId))
    await audit(tx, { actorUserId: m.actor.id, action: 'branch.closure_remove', entityType: 'branch', entityId: branchId, meta: { date: row.date }, ip: m.ip })
  })
  invalidate()
}

export async function listZones(actor: CurrentUser, branchId: number) {
  await requireBranchAccess(actor, branchId)
  return db().select().from(deliveryZones).where(eq(deliveryZones.branchId, branchId)).orderBy(asc(deliveryZones.postcodePrefix))
}

export async function createZone(branchId: number, input: z.output<typeof v.zoneCreate>, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  await assertBranch(branchId)
  try {
    const id = await db().transaction(async (tx) => {
      const [{ id }] = await tx.insert(deliveryZones).values({ ...input, branchId }).$returningId()
      await audit(tx, { actorUserId: m.actor.id, action: 'zone.create', entityType: 'delivery_zone', entityId: id, meta: { branchId, ...input }, ip: m.ip })
      return id
    })
    return (await db().select().from(deliveryZones).where(eq(deliveryZones.id, id)))[0]
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('A zone with that postcode prefix already exists for this branch')
    throw err
  }
}

export async function updateZone(branchId: number, zoneId: number, input: z.output<typeof v.zoneUpdate>, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  try {
    await db().transaction(async (tx) => {
      const [row] = await tx.select({ id: deliveryZones.id }).from(deliveryZones).where(and(eq(deliveryZones.id, zoneId), eq(deliveryZones.branchId, branchId)))
      if (!row) throw notFound('Delivery zone')
      if (Object.keys(input).length) await tx.update(deliveryZones).set(input).where(eq(deliveryZones.id, zoneId))
      await audit(tx, { actorUserId: m.actor.id, action: 'zone.update', entityType: 'delivery_zone', entityId: zoneId, meta: input, ip: m.ip })
    })
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('A zone with that postcode prefix already exists for this branch')
    throw err
  }
  return (await db().select().from(deliveryZones).where(eq(deliveryZones.id, zoneId)))[0]
}

export async function deleteZone(branchId: number, zoneId: number, m: Meta) {
  await requireBranchAccess(m.actor, branchId)
  await db().transaction(async (tx) => {
    const [row] = await tx.select().from(deliveryZones).where(and(eq(deliveryZones.id, zoneId), eq(deliveryZones.branchId, branchId)))
    if (!row) throw notFound('Delivery zone')
    await tx.delete(deliveryZones).where(eq(deliveryZones.id, zoneId))
    await audit(tx, { actorUserId: m.actor.id, action: 'zone.delete', entityType: 'delivery_zone', entityId: zoneId, meta: { prefix: row.postcodePrefix }, ip: m.ip })
  })
}
