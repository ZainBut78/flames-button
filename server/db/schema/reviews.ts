import { boolean, char, index, mysqlEnum, mysqlTable, tinyint, varchar } from 'drizzle-orm/mysql-core'
import { createdAt, fk, pk } from './columns'
import { users } from './auth'
import { products } from './menu'

/**
 * Customer ratings for menu items.
 * - `isDemo` rows exist only for development previews and are never shown in production
 *   (UK DMCC Act 2024 bans fake reviews). Remove them with `pnpm db:clear-demo-reviews`.
 * - `ipHash` is a salted SHA-256 of the reviewer's IP (for abuse limits), never the raw IP.
 */
export const productReviews = mysqlTable(
  'product_reviews',
  {
    id: pk(),
    productId: fk('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    rating: tinyint('rating', { unsigned: true }).notNull(),
    comment: varchar('comment', { length: 500 }),
    authorName: varchar('author_name', { length: 60 }).notNull(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    ipHash: char('ip_hash', { length: 64 }),
    isDemo: boolean('is_demo').notNull().default(false),
    isHidden: boolean('is_hidden').notNull().default(false),
    createdAt: createdAt('created_at'),
  },
  (t) => [
    index('reviews_product_idx').on(t.productId, t.isHidden, t.id),
    index('reviews_ip_idx').on(t.ipHash, t.createdAt),
  ],
)

export const STORE_REVIEW_SOURCES = ['website', 'google', 'foodhub'] as const
export const STORE_REVIEW_STATUSES = ['pending', 'published', 'hidden'] as const

/**
 * Reviews of the takeaway as a whole (the /reviews page).
 * New website reviews start as 'pending' and go live when an admin approves them.
 * `source` says where a review really came from, so imported ones are never passed off as written here.
 */
export const storeReviews = mysqlTable(
  'store_reviews',
  {
    id: pk(),
    authorName: varchar('author_name', { length: 60 }).notNull(),
    rating: tinyint('rating', { unsigned: true }).notNull(),
    comment: varchar('comment', { length: 1000 }).notNull(),
    source: mysqlEnum('source', STORE_REVIEW_SOURCES).notNull().default('website'),
    status: mysqlEnum('status', STORE_REVIEW_STATUSES).notNull().default('pending'),
    ipHash: char('ip_hash', { length: 64 }),
    /** development-only sample, never shown on a real domain */
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: createdAt('created_at'),
  },
  (t) => [index('store_reviews_status_idx').on(t.status, t.id), index('store_reviews_ip_idx').on(t.ipHash, t.createdAt)],
)
