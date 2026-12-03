import { sql } from 'drizzle-orm'
import { bigint, datetime, int } from 'drizzle-orm/mysql-core'

/** BIGINT UNSIGNED AUTO_INCREMENT primary key (InnoDB clusters on it). */
export const pk = () => bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey()

/** Foreign key column to a `pk()` column. */
export const fk = (name: string) => bigint(name, { mode: 'number', unsigned: true })

/** Integer pence. */
export const pence = (name: string) => int(name, { unsigned: true })

/** DATETIME(3), always UTC (the pool sets timezone 'Z'). */
export const ts = (name: string) => datetime(name, { mode: 'date', fsp: 3 })

/** Insert-only timestamp defaulting to now. */
export const createdAt = (name: string) => ts(name).notNull().default(sql`CURRENT_TIMESTAMP(3)`)

export const timestamps = {
  createdAt: ts('created_at').notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  updatedAt: ts('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`)
    .$onUpdate(() => new Date()),
}
