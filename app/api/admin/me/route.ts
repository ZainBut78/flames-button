import { asc, inArray } from 'drizzle-orm'
import { accessibleBranchIds } from '@/server/auth/session'
import { can, PERMISSIONS } from '@/server/auth/permissions'
import { db } from '@/server/db/client'
import { branches } from '@/server/db/schema/branches'
import { adminRoute } from '@/server/lib/admin-route'

// GET /api/admin/me — who is using the admin panel, what they may do, and which branches they see.
// The UI uses `permissions` to show/hide menu items and buttons (the server still enforces everything).
export const GET = adminRoute('orders:view_branch', async ({ meta }) => {
  const { actor } = meta
  const ids = await accessibleBranchIds(actor.id, actor.role)
  const list = await db()
    .select({ id: branches.id, slug: branches.slug, name: branches.name, isActive: branches.isActive, acceptingOrders: branches.acceptingOrders })
    .from(branches)
    .where(ids === 'all' ? undefined : inArray(branches.id, ids.length ? ids : [0]))
    .orderBy(asc(branches.name))
  return {
    user: { id: actor.id, name: actor.name, email: actor.email, role: actor.role },
    permissions: PERMISSIONS.filter((p) => can(actor.role, p)),
    branches: list,
  }
})
