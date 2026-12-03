import { describe, expect, it } from 'vitest'
import { ROLES, type Role } from '@/server/db/schema/auth'
import { can, PERMISSIONS, type Permission } from '@/server/auth/permissions'

// The design doc §5 matrix, written out independently of the implementation.
const EXPECTED: Record<Permission, Role[]> = {
  'order:place': ['customer', 'staff', 'manager', 'admin'],
  'profile:manage': ['customer', 'staff', 'manager', 'admin'],
  'orders:view_own': ['customer', 'staff', 'manager', 'admin'],
  'orders:view_branch': ['staff', 'manager', 'admin'],
  'orders:update_status': ['staff', 'manager', 'admin'],
  'menu:toggle_availability': ['staff', 'manager', 'admin'],
  'branches:pause': ['staff', 'manager', 'admin'],
  'reports:view': ['manager', 'admin'],
  'emails:manage': ['admin'],
  'orders:cancel': ['manager', 'admin'],
  'orders:refund': ['manager', 'admin'],
  'menu:edit': ['manager', 'admin'],
  'branches:edit': ['manager', 'admin'],
  'branches:create': ['admin'],
  'users:manage': ['admin'],
  'audit:view': ['admin'],
}

describe('permission matrix', () => {
  for (const permission of PERMISSIONS) {
    for (const role of ROLES) {
      const allowed = EXPECTED[permission].includes(role)
      it(`${role} ${allowed ? 'can' : 'cannot'} ${permission}`, () => {
        expect(can(role, permission)).toBe(allowed)
      })
    }
  }

  it('covers every permission', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...PERMISSIONS].sort())
  })
})
