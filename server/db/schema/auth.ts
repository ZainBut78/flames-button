import { boolean, index, mysqlEnum, mysqlTable, primaryKey, text, varchar } from 'drizzle-orm/mysql-core'
import { fk, pk, timestamps, ts } from './columns'
import { branches } from './branches'

/**
 * Better Auth core tables (user / session / account / verification).
 * Object keys must match Better Auth's field names (camelCase); the SQL
 * column names are snake_case. Shape matches better-auth@1.7 core schema.
 */

export const ROLES = ['customer', 'staff', 'manager', 'admin'] as const
export type Role = (typeof ROLES)[number]

export const users = mysqlTable(
  'users',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: varchar('image', { length: 500 }),
    // ── our fields (Better Auth additionalFields) ──
    role: mysqlEnum('role', ROLES).notNull().default('customer'),
    phone: varchar('phone', { length: 20 }),
    marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
    isBanned: boolean('is_banned').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('users_role_idx').on(t.role)],
)

export const sessions = mysqlTable(
  'sessions',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    expiresAt: ts('expires_at').notNull(),
    token: varchar('token', { length: 255 }).notNull().unique(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: varchar('user_agent', { length: 500 }),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
)

export const accounts = mysqlTable(
  'accounts',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    accountId: varchar('account_id', { length: 255 }).notNull(),
    providerId: varchar('provider_id', { length: 64 }).notNull(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: ts('access_token_expires_at'),
    refreshTokenExpiresAt: ts('refresh_token_expires_at'),
    scope: varchar('scope', { length: 500 }),
    password: varchar('password', { length: 255 }),
    ...timestamps,
  },
  (t) => [index('accounts_user_idx').on(t.userId), index('accounts_provider_idx').on(t.providerId, t.accountId)],
)

export const verifications = mysqlTable(
  'verifications',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    identifier: varchar('identifier', { length: 255 }).notNull(),
    value: text('value').notNull(),
    expiresAt: ts('expires_at').notNull(),
    ...timestamps,
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
)

/** Which branches a staff member / manager works at. Admins see every branch. */
export const staffBranches = mysqlTable(
  'staff_branches',
  {
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    branchId: fk('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.branchId] }), index('staff_branches_branch_idx').on(t.branchId)],
)

export const addresses = mysqlTable(
  'addresses',
  {
    id: pk(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 40 }),
    line1: varchar('line1', { length: 120 }).notNull(),
    line2: varchar('line2', { length: 120 }),
    city: varchar('city', { length: 80 }).notNull(),
    postcode: varchar('postcode', { length: 8 }).notNull(),
    instructions: varchar('instructions', { length: 300 }),
    isDefault: boolean('is_default').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('addresses_user_idx').on(t.userId)],
)
