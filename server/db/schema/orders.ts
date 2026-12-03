import { char, index, int, mysqlEnum, mysqlTable, smallint, varchar } from 'drizzle-orm/mysql-core'
import { createdAt, fk, pence, pk, timestamps, ts } from './columns'
import { users } from './auth'
import { branches } from './branches'
import { modifiers, products } from './menu'

export const ORDER_STATUSES = [
  'pending_payment',
  'placed',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'completed',
  'cancelled',
  'rejected',
  'expired',
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const FULFILMENTS = ['delivery', 'collection'] as const
export type Fulfilment = (typeof FULFILMENTS)[number]

export const PAYMENT_METHODS = ['card', 'cash'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const ORDER_PAYMENT_STATUSES = ['unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded'] as const
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number]

export const orders = mysqlTable(
  'orders',
  {
    id: pk(),
    orderNumber: varchar('order_number', { length: 12 }).notNull().unique(),
    trackingToken: char('tracking_token', { length: 43 }).notNull().unique(),
    idempotencyKey: varchar('idempotency_key', { length: 64 }).notNull().unique(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    branchId: fk('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    fulfilment: mysqlEnum('fulfilment', FULFILMENTS).notNull(),
    status: mysqlEnum('status', ORDER_STATUSES).notNull(),
    paymentMethod: mysqlEnum('payment_method', PAYMENT_METHODS).notNull(),
    paymentStatus: mysqlEnum('payment_status', ORDER_PAYMENT_STATUSES).notNull().default('unpaid'),

    customerName: varchar('customer_name', { length: 120 }).notNull(),
    customerEmail: varchar('customer_email', { length: 255 }).notNull(),
    customerPhone: varchar('customer_phone', { length: 20 }).notNull(),

    deliveryLine1: varchar('delivery_line1', { length: 120 }),
    deliveryLine2: varchar('delivery_line2', { length: 120 }),
    deliveryCity: varchar('delivery_city', { length: 80 }),
    deliveryPostcode: varchar('delivery_postcode', { length: 8 }),
    deliveryInstructions: varchar('delivery_instructions', { length: 300 }),

    subtotalPence: pence('subtotal_pence').notNull(),
    deliveryFeePence: pence('delivery_fee_pence').notNull().default(0),
    discountPence: pence('discount_pence').notNull().default(0),
    totalPence: pence('total_pence').notNull(),

    customerNotes: varchar('customer_notes', { length: 500 }),
    /** NULL = as soon as possible. */
    scheduledFor: ts('scheduled_for'),
    estimatedReadyAt: ts('estimated_ready_at'),

    placedAt: ts('placed_at'),
    acceptedAt: ts('accepted_at'),
    readyAt: ts('ready_at'),
    outForDeliveryAt: ts('out_for_delivery_at'),
    completedAt: ts('completed_at'),
    cancelledAt: ts('cancelled_at'),
    cancelReason: varchar('cancel_reason', { length: 255 }),
    ...timestamps,
  },
  (t) => [
    // Kitchen board: active orders at a branch.
    index('orders_branch_status_idx').on(t.branchId, t.status, t.id),
    // Admin polling: rows changed since T.
    index('orders_branch_updated_idx').on(t.branchId, t.updatedAt),
    // "My orders", keyset-paginated by id.
    index('orders_user_idx').on(t.userId, t.id),
    // Support lookup + claiming guest orders.
    index('orders_email_idx').on(t.customerEmail, t.id),
    // Admin search by phone ("customer is on the phone").
    index('orders_phone_idx').on(t.customerPhone, t.id),
    // Reports by date range.
    index('orders_placed_at_idx').on(t.placedAt),
    // Expiry job: stale pending_payment orders.
    index('orders_status_created_idx').on(t.status, t.createdAt),
  ],
)

export const orderItems = mysqlTable(
  'order_items',
  {
    id: pk(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: fk('product_id').references(() => products.id, { onDelete: 'set null' }),
    productName: varchar('product_name', { length: 120 }).notNull(),
    /** Base price + chosen modifiers, per unit. */
    unitPricePence: pence('unit_price_pence').notNull(),
    quantity: smallint('quantity', { unsigned: true }).notNull(),
    lineTotalPence: pence('line_total_pence').notNull(),
    notes: varchar('notes', { length: 200 }),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
)

export const orderItemModifiers = mysqlTable(
  'order_item_modifiers',
  {
    id: pk(),
    orderItemId: fk('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    modifierId: fk('modifier_id').references(() => modifiers.id, { onDelete: 'set null' }),
    groupName: varchar('group_name', { length: 80 }).notNull(),
    modifierName: varchar('modifier_name', { length: 80 }).notNull(),
    priceDeltaPence: pence('price_delta_pence').notNull(),
  },
  (t) => [index('oim_item_idx').on(t.orderItemId)],
)

export const orderStatusHistory = mysqlTable(
  'order_status_history',
  {
    id: pk(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    fromStatus: mysqlEnum('from_status', ORDER_STATUSES),
    toStatus: mysqlEnum('to_status', ORDER_STATUSES).notNull(),
    /** NULL = system (webhook, cron). */
    changedByUserId: varchar('changed_by_user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    note: varchar('note', { length: 255 }),
    createdAt: createdAt('created_at'),
  },
  (t) => [index('osh_order_idx').on(t.orderId, t.createdAt)],
)

export const PAYMENT_PROVIDERS = ['stripe', 'cash'] as const
export const PAYMENT_STATUSES = ['pending', 'succeeded', 'failed', 'refunded', 'partially_refunded'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export const payments = mysqlTable(
  'payments',
  {
    id: pk(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: mysqlEnum('provider', PAYMENT_PROVIDERS).notNull(),
    providerPaymentId: varchar('provider_payment_id', { length: 255 }).unique(),
    amountPence: pence('amount_pence').notNull(),
    currency: char('currency', { length: 3 }).notNull().default('GBP'),
    status: mysqlEnum('status', PAYMENT_STATUSES).notNull().default('pending'),
    refundedPence: int('refunded_pence', { unsigned: true }).notNull().default(0),
    failureReason: varchar('failure_reason', { length: 255 }),
    ...timestamps,
  },
  (t) => [index('payments_order_idx').on(t.orderId)],
)
