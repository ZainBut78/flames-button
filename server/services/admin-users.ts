import 'server-only'
import { randomBytes, randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import { and, count, desc, eq, inArray, like, lt, max, or, sum, type SQL } from 'drizzle-orm'
import type { z } from 'zod'
import { auth } from '@/server/auth/auth'
import { inviteContext } from '@/server/auth/invite-context'
import { db } from '@/server/db/client'
import { accounts, addresses, sessions, staffBranches, users } from '@/server/db/schema/auth'
import { branches } from '@/server/db/schema/branches'
import { orders } from '@/server/db/schema/orders'
import { auditLogs } from '@/server/db/schema/system'
import type { CurrentUser } from '@/server/auth/session'
import { env } from '@/server/lib/env'
import { AppError, forbidden, notFound } from '@/server/lib/errors'
import type * as v from '@/server/validation/admin'
import { audit } from './audit'
import { SALE_STATUSES } from './reports'

type Meta = { actor: CurrentUser; ip: string | null }

const userColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  emailVerified: users.emailVerified,
  role: users.role,
  phone: users.phone,
  isBanned: users.isBanned,
  createdAt: users.createdAt,
}

/** Escape LIKE wildcards in user input. */
const likeSafe = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

export async function listUsers(q: z.output<typeof v.usersQuery>) {
  const filters: (SQL | undefined)[] = [
    q.role ? eq(users.role, q.role) : undefined,
    q.cursor ? lt(users.createdAt, new Date(q.cursor)) : undefined,
    q.q ? or(like(users.email, `${likeSafe(q.q.toLowerCase())}%`), like(users.name, `${likeSafe(q.q)}%`)) : undefined,
  ]
  const rows = await db().select(userColumns).from(users).where(and(...filters)).orderBy(desc(users.createdAt)).limit(q.limit + 1)
  const hasMore = rows.length > q.limit
  const page = rows.slice(0, q.limit)
  const ids = page.map((u) => u.id)
  const links = ids.length ? await db().select().from(staffBranches).where(inArray(staffBranches.userId, ids)) : []
  return {
    users: page.map((u) => ({ ...u, branchIds: links.filter((l) => l.userId === u.id).map((l) => l.branchId) })),
    nextCursor: hasMore ? page[page.length - 1].createdAt.toISOString() : null,
  }
}

async function loadUser(id: string) {
  const [u] = await db().select(userColumns).from(users).where(eq(users.id, id))
  if (!u) throw notFound('User')
  return u
}

export async function setUserRole(userId: string, role: z.output<typeof v.roleSchema>['role'], m: Meta) {
  if (userId === m.actor.id) throw forbidden("You can't change your own role")
  const target = await loadUser(userId)
  await db().transaction(async (tx) => {
    if (target.role === 'admin' && role !== 'admin') {
      const [{ n }] = await tx.select({ n: count() }).from(users).where(eq(users.role, 'admin'))
      if (n <= 1) throw new AppError('CONFLICT', "Can't demote the last admin")
    }
    await tx.update(users).set({ role }).where(eq(users.id, userId))
    if (role === 'customer') await tx.delete(staffBranches).where(eq(staffBranches.userId, userId))
    await audit(tx, { actorUserId: m.actor.id, action: 'user.role_change', entityType: 'user', entityId: userId, meta: { from: target.role, to: role }, ip: m.ip })
  })
  return loadUser(userId)
}

export async function setUserBranches(userId: string, branchIds: number[], m: Meta) {
  const target = await loadUser(userId)
  if (target.role !== 'staff' && target.role !== 'manager') throw new AppError('VALIDATION', 'Only staff and managers are assigned to branches')
  const unique = [...new Set(branchIds)]
  await db().transaction(async (tx) => {
    if (unique.length) {
      const found = await tx.select({ id: branches.id }).from(branches).where(inArray(branches.id, unique))
      if (found.length !== unique.length) throw new AppError('VALIDATION', 'Unknown branch', { fields: { branchIds: ['One or more branches do not exist'] } })
    }
    await tx.delete(staffBranches).where(eq(staffBranches.userId, userId))
    if (unique.length) await tx.insert(staffBranches).values(unique.map((branchId) => ({ userId, branchId })))
    await audit(tx, { actorUserId: m.actor.id, action: 'user.branches_change', entityType: 'user', entityId: userId, meta: { branchIds: unique }, ip: m.ip })
  })
  return { userId, branchIds: unique }
}

export async function setUserBanned(userId: string, banned: boolean, m: Meta) {
  if (userId === m.actor.id) throw forbidden("You can't ban yourself")
  const target = await loadUser(userId)
  if (target.role === 'admin') throw forbidden('Demote an admin before banning them')
  await db().transaction(async (tx) => {
    await tx.update(users).set({ isBanned: banned }).where(eq(users.id, userId))
    // Sign them out everywhere.
    if (banned) await tx.delete(sessions).where(eq(sessions.userId, userId))
    await audit(tx, { actorUserId: m.actor.id, action: banned ? 'user.ban' : 'user.unban', entityType: 'user', entityId: userId, ip: m.ip })
  })
  return loadUser(userId)
}

/** Customer/staff profile for support: details, branches, order stats and recent orders. */
export async function getUserDetail(userId: string) {
  const user = await loadUser(userId)
  const [links, [stats], recent, addrs] = await Promise.all([
    db().select({ branchId: staffBranches.branchId }).from(staffBranches).where(eq(staffBranches.userId, userId)),
    db()
      .select({ orders: count(), totalSpentPence: sum(orders.totalPence), lastOrderAt: max(orders.createdAt) })
      .from(orders)
      .where(and(eq(orders.userId, userId), inArray(orders.status, SALE_STATUSES))),
    db()
      .select({ orderNumber: orders.orderNumber, status: orders.status, totalPence: orders.totalPence, fulfilment: orders.fulfilment, createdAt: orders.createdAt })
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.id))
      .limit(10),
    db()
      .select({ id: addresses.id, label: addresses.label, line1: addresses.line1, city: addresses.city, postcode: addresses.postcode })
      .from(addresses)
      .where(eq(addresses.userId, userId)),
  ])
  return {
    ...user,
    branchIds: links.map((l) => l.branchId),
    stats: { orders: stats?.orders ?? 0, totalSpentPence: Number(stats?.totalSpentPence ?? 0), lastOrderAt: stats?.lastOrderAt ?? null },
    recentOrders: recent,
    addresses: addrs,
  }
}

async function sendPasswordLink(email: string, invite: boolean) {
  const redirectTo = `${env().APP_URL}/reset-password`
  const send = () => auth().api.requestPasswordReset({ body: { email, redirectTo } })
  await (invite ? inviteContext.run({ invite: true }, send) : send())
}

/**
 * Create a staff/manager/admin account directly and email them a link to set
 * their password. No password ever passes through the admin.
 */
export async function inviteStaff(input: z.output<typeof v.inviteSchema>, m: Meta) {
  const email = input.email.toLowerCase()
  const [existing] = await db().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (existing) throw new AppError('CONFLICT', 'An account with this email already exists — change its role instead', { details: { userId: existing.id } })
  const unique = [...new Set(input.branchIds)]
  if (input.role !== 'admin' && unique.length === 0) throw new AppError('VALIDATION', 'Assign at least one branch', { fields: { branchIds: ['Assign at least one branch'] } })

  const id = randomUUID()
  await db().transaction(async (tx) => {
    if (unique.length) {
      const found = await tx.select({ id: branches.id }).from(branches).where(inArray(branches.id, unique))
      if (found.length !== unique.length) throw new AppError('VALIDATION', 'Unknown branch', { fields: { branchIds: ['One or more branches do not exist'] } })
    }
    await tx.insert(users).values({ id, name: input.name, email, emailVerified: false, role: input.role })
    // A credential account with an unguessable password; the invitee replaces it via the emailed link.
    await tx.insert(accounts).values({ id: randomUUID(), accountId: id, providerId: 'credential', userId: id, password: await hashPassword(randomBytes(32).toString('base64url')) })
    if (input.role !== 'admin' && unique.length) await tx.insert(staffBranches).values(unique.map((branchId) => ({ userId: id, branchId })))
    await audit(tx, { actorUserId: m.actor.id, action: 'user.invite', entityType: 'user', entityId: id, meta: { email, role: input.role, branchIds: unique }, ip: m.ip })
  })
  await sendPasswordLink(email, true)
  return getUserDetail(id)
}

/** (Re)send a set-password link — for expired invites or a staff member who's locked out. */
export async function sendUserPasswordLink(userId: string, m: Meta) {
  const user = await loadUser(userId)
  const neverSignedIn = !(await db().select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId)).limit(1))[0]
  const invite = !user.emailVerified && neverSignedIn && user.role !== 'customer'
  await sendPasswordLink(user.email, invite)
  await audit(db(), { actorUserId: m.actor.id, action: invite ? 'user.invite_resend' : 'user.password_link', entityType: 'user', entityId: userId, ip: m.ip })
  return { sent: true, kind: invite ? 'invite' : 'reset' }
}

export async function listAuditLogs(q: z.output<typeof v.auditQuery>) {
  const rows = await db()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      meta: auditLogs.meta,
      ip: auditLogs.ip,
      createdAt: auditLogs.createdAt,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(
      and(
        q.entityType ? eq(auditLogs.entityType, q.entityType) : undefined,
        q.entityId ? eq(auditLogs.entityId, q.entityId) : undefined,
        q.cursor ? lt(auditLogs.id, q.cursor) : undefined,
      ),
    )
    .orderBy(desc(auditLogs.id))
    .limit(q.limit + 1)
  const hasMore = rows.length > q.limit
  const page = rows.slice(0, q.limit)
  return { logs: page, nextCursor: hasMore ? page[page.length - 1].id : null }
}
