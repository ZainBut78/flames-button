import type { Role } from '@/server/db/schema/auth'

/**
 * Role-based permissions (design doc §5). Pure data + functions, so the
 * whole matrix is unit-tested. Branch scoping (staff/manager only see their
 * own branches) is checked separately by `requireBranchAccess`.
 */
export const PERMISSIONS = [
  'order:place',
  'profile:manage',
  'orders:view_own',
  'orders:view_branch',
  'orders:update_status',
  'orders:cancel',
  'orders:refund',
  'menu:toggle_availability',
  'branches:pause',
  'menu:edit',
  'branches:edit',
  'reports:view',
  'branches:create',
  'users:manage',
  'audit:view',
  'emails:manage',
] as const
export type Permission = (typeof PERMISSIONS)[number]

const CUSTOMER: Permission[] = ['order:place', 'profile:manage', 'orders:view_own']
const STAFF: Permission[] = [...CUSTOMER, 'orders:view_branch', 'orders:update_status', 'menu:toggle_availability', 'branches:pause']
const MANAGER: Permission[] = [...STAFF, 'orders:cancel', 'orders:refund', 'menu:edit', 'branches:edit', 'reports:view']
const ADMIN: Permission[] = [...PERMISSIONS]

const MATRIX: Record<Role, ReadonlySet<Permission>> = {
  customer: new Set(CUSTOMER),
  staff: new Set(STAFF),
  manager: new Set(MANAGER),
  admin: new Set(ADMIN),
}

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role]?.has(permission) ?? false
}

export const isStaffRole = (role: Role) => role === 'staff' || role === 'manager' || role === 'admin'

/** Roles ordered by privilege, used to stop a manager promoting someone above themselves. */
export const ROLE_RANK: Record<Role, number> = { customer: 0, staff: 1, manager: 2, admin: 3 }
