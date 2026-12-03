import { boolean, date, decimal, index, int, mysqlTable, smallint, time, tinyint, uniqueIndex, varchar } from 'drizzle-orm/mysql-core'
import { fk, pence, pk, timestamps } from './columns'

export const branches = mysqlTable('branches', {
  id: pk(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  email: varchar('email', { length: 255 }),
  line1: varchar('line1', { length: 120 }).notNull(),
  line2: varchar('line2', { length: 120 }),
  city: varchar('city', { length: 80 }).notNull(),
  postcode: varchar('postcode', { length: 8 }).notNull(),
  lat: decimal('lat', { precision: 9, scale: 6 }),
  lng: decimal('lng', { precision: 9, scale: 6 }),
  isActive: boolean('is_active').notNull().default(true),
  acceptsDelivery: boolean('accepts_delivery').notNull().default(true),
  acceptsCollection: boolean('accepts_collection').notNull().default(true),
  /** Staff "pause orders" switch for busy periods. */
  acceptingOrders: boolean('accepting_orders').notNull().default(true),
  prepTimeMinutes: smallint('prep_time_minutes', { unsigned: true }).notNull().default(20),
  ...timestamps,
})

export const branchOpeningHours = mysqlTable(
  'branch_opening_hours',
  {
    id: pk(),
    branchId: fk('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    /** 0 = Monday … 6 = Sunday */
    dayOfWeek: tinyint('day_of_week', { unsigned: true }).notNull(),
    opensAt: time('opens_at').notNull(),
    /** Earlier than opens_at = slot runs past midnight. */
    closesAt: time('closes_at').notNull(),
  },
  (t) => [index('opening_hours_branch_day_idx').on(t.branchId, t.dayOfWeek)],
)

export const branchClosures = mysqlTable(
  'branch_closures',
  {
    id: pk(),
    branchId: fk('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    reason: varchar('reason', { length: 200 }),
  },
  (t) => [uniqueIndex('closures_branch_date_uq').on(t.branchId, t.date)],
)

export const deliveryZones = mysqlTable(
  'delivery_zones',
  {
    id: pk(),
    branchId: fk('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    /** Area ("M"), outward code ("M14") or sector ("M14 5"). Most specific wins. */
    postcodePrefix: varchar('postcode_prefix', { length: 8 }).notNull(),
    feePence: pence('fee_pence').notNull(),
    minOrderPence: pence('min_order_pence').notNull().default(0),
    etaMinutes: int('eta_minutes', { unsigned: true }).notNull().default(30),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('zones_branch_prefix_uq').on(t.branchId, t.postcodePrefix)],
)
