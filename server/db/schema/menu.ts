import { boolean, index, int, mysqlEnum, mysqlTable, primaryKey, smallint, varchar } from 'drizzle-orm/mysql-core'
import { fk, pence, pk, timestamps, ts } from './columns'
import { branches } from './branches'

export const categories = mysqlTable(
  'categories',
  {
    id: pk(),
    slug: varchar('slug', { length: 80 }).notNull().unique(),
    name: varchar('name', { length: 80 }).notNull(),
    sortOrder: int('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    deletedAt: ts('deleted_at'),
    ...timestamps,
  },
  (t) => [index('categories_active_sort_idx').on(t.isActive, t.sortOrder)],
)

export const products = mysqlTable(
  'products',
  {
    id: pk(),
    categoryId: fk('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    slug: varchar('slug', { length: 80 }).notNull().unique(),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 500 }).notNull().default(''),
    pricePence: pence('price_pence').notNull(),
    imageUrl: varchar('image_url', { length: 500 }),
    tag: varchar('tag', { length: 30 }),
    calories: smallint('calories', { unsigned: true }),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: int('sort_order').notNull().default(0),
    deletedAt: ts('deleted_at'),
    ...timestamps,
  },
  (t) => [index('products_category_active_sort_idx').on(t.categoryId, t.isActive, t.sortOrder)],
)

/** The 14 allergens UK food businesses must declare (Food Information Regulations 2014). */
export const ALLERGENS = [
  'celery',
  'cereals_gluten',
  'crustaceans',
  'eggs',
  'fish',
  'lupin',
  'milk',
  'molluscs',
  'mustard',
  'tree_nuts',
  'peanuts',
  'sesame',
  'soya',
  'sulphites',
] as const
export type Allergen = (typeof ALLERGENS)[number]

export const productAllergens = mysqlTable(
  'product_allergens',
  {
    productId: fk('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    allergen: mysqlEnum('allergen', ALLERGENS).notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.allergen] })],
)

/** Per-branch "sold out". No row = available. */
export const branchProductOverrides = mysqlTable(
  'branch_product_overrides',
  {
    branchId: fk('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    productId: fk('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    isAvailable: boolean('is_available').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.branchId, t.productId] })],
)

export const modifierGroups = mysqlTable('modifier_groups', {
  id: pk(),
  name: varchar('name', { length: 80 }).notNull(),
  /** > 0 means the customer must choose. */
  minSelect: smallint('min_select', { unsigned: true }).notNull().default(0),
  maxSelect: smallint('max_select', { unsigned: true }).notNull().default(1),
  deletedAt: ts('deleted_at'),
  ...timestamps,
})

export const modifiers = mysqlTable(
  'modifiers',
  {
    id: pk(),
    groupId: fk('group_id')
      .notNull()
      .references(() => modifierGroups.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    priceDeltaPence: pence('price_delta_pence').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: int('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('modifiers_group_active_idx').on(t.groupId, t.isActive)],
)

export const productModifierGroups = mysqlTable(
  'product_modifier_groups',
  {
    productId: fk('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    groupId: fk('group_id')
      .notNull()
      .references(() => modifierGroups.id, { onDelete: 'cascade' }),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.groupId] }), index('pmg_group_idx').on(t.groupId)],
)
