import 'server-only'
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import { env } from '@/server/lib/env'
import * as schema from './schema'

export type DB = MySql2Database<typeof schema>
/** A transaction handle has the same query API as the db. */
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
export type DbOrTx = DB | Tx

/**
 * One shared connection pool per process. Stored on globalThis so dev
 * hot-reloads don't open a new pool on every edit.
 */
const g = globalThis as unknown as { __fbPool?: mysql.Pool; __fbDb?: DB }

function createPool() {
  const e = env()
  const pool = mysql.createPool({
    uri: e.DATABASE_URL,
    connectionLimit: e.DB_POOL_LIMIT,
    // Callers queue for a free connection, but never unboundedly.
    queueLimit: 200,
    waitForConnections: true,
    connectTimeout: 10_000,
    idleTimeout: 60_000,
    maxIdle: Math.min(e.DB_POOL_LIMIT, 5),
    enableKeepAlive: true,
    // Store and read DATETIME as UTC.
    timezone: 'Z',
    charset: 'utf8mb4_unicode_ci',
    // DECIMAL as string (lat/lng); avoids float surprises.
    decimalNumbers: false,
  })
  // `timezone: 'Z'` only controls how JS dates are converted. Columns that default to
  // CURRENT_TIMESTAMP use MySQL's OWN clock, which is the server's local zone (e.g. PST on a
  // laptop) — so created_at would disagree with every UTC date we write ourselves, and
  // "unpaid for 30 minutes" / daily reports would be off by hours. Pin every connection to UTC.
  pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'")
  })
  return pool
}

/** Lazily created so importing this module never needs a DB (e.g. during `next build`). */
export function db(): DB {
  if (!g.__fbDb) {
    g.__fbPool ??= createPool()
    g.__fbDb = drizzle({ client: g.__fbPool, schema, mode: 'default' })
  }
  return g.__fbDb
}

export async function closeDb() {
  await g.__fbPool?.end()
  g.__fbPool = undefined
  g.__fbDb = undefined
}

/** Affected rows from a mysql2 UPDATE/DELETE result. */
export function affectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result
  return (header as { affectedRows?: number })?.affectedRows ?? 0
}

/** True for MySQL duplicate-key errors (ER_DUP_ENTRY), optionally on a specific index. */
export function isDuplicateKey(err: unknown, indexName?: string): boolean {
  let e: unknown = err
  // drizzle wraps driver errors in `cause`
  for (let i = 0; i < 3 && e; i++) {
    const code = (e as { code?: string }).code
    if (code === 'ER_DUP_ENTRY') {
      if (!indexName) return true
      return String((e as { message?: string }).message ?? '').includes(indexName)
    }
    e = (e as { cause?: unknown }).cause
  }
  return false
}

export { schema }
