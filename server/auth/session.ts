import 'server-only'
import { eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { cache } from 'react'
import { db } from '@/server/db/client'
import { staffBranches, users, type Role } from '@/server/db/schema/auth'
import { AppError, forbidden, unauthenticated } from '@/server/lib/errors'
import { auth } from './auth'
import { can, isStaffRole, type Permission } from './permissions'

export type CurrentUser = {
  id: string
  name: string
  email: string
  emailVerified: boolean
  role: Role
  phone: string | null
}

/**
 * The signed-in user, or null. Deduplicated per request.
 *
 * The session comes from Better Auth (usually from the signed cookie cache),
 * but role and ban status are always read fresh from the users table so a
 * demotion or ban takes effect immediately.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const requestHeaders = await headers() // request-time API first, before touching auth/env
  const session = await auth().api.getSession({ headers: requestHeaders })
  if (!session) return null
  const [row] = await db()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      emailVerified: users.emailVerified,
      role: users.role,
      phone: users.phone,
      isBanned: users.isBanned,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)
  if (!row || row.isBanned) return null
  const { isBanned: _banned, ...user } = row
  return user
})

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) throw unauthenticated()
  return user
}

/** Signed in AND has the permission. Staff-level permissions also need a verified email. */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser()
  if (!can(user.role, permission)) throw forbidden()
  if (isStaffRole(user.role) && !user.emailVerified) {
    throw new AppError('FORBIDDEN', 'Verify your email address before using staff features')
  }
  return user
}

/** Branch ids the user may act on: 'all' for admins, their assigned branches otherwise. */
export const accessibleBranchIds = cache(async (userId: string, role: Role): Promise<'all' | number[]> => {
  if (role === 'admin') return 'all'
  if (!isStaffRole(role)) return []
  const rows = await db().select({ branchId: staffBranches.branchId }).from(staffBranches).where(eq(staffBranches.userId, userId))
  return rows.map((r) => r.branchId)
})

export async function requireBranchAccess(user: CurrentUser, branchId: number) {
  const ids = await accessibleBranchIds(user.id, user.role)
  if (ids !== 'all' && !ids.includes(branchId)) throw forbidden('You do not have access to this branch')
}
