// Runs before `next build` (see the "build" script). Does nothing unless switched on by env vars,
// so local and CI builds are unaffected. On Hostinger Business hosting there is no deploy hook,
// so the build is the one place to bring the database up to date:
//   MIGRATE_ON_BUILD=true  → apply pending migrations in ./drizzle (safe on every deploy)
//   SEED_ON_BUILD=true     → also run the seed (FIRST deploy only: it resets the menu, hours and
//                            delivery areas to server/db/data — switch it off afterwards)
import { spawnSync } from 'node:child_process'
import mysql from 'mysql2/promise'
import { drizzle } from 'drizzle-orm/mysql2'
import { migrate } from 'drizzle-orm/mysql2/migrator'

try {
  process.loadEnvFile('.env')
} catch {
  // no .env — Hostinger injects the variables directly
}

const on = (name) => process.env[name] === 'true'

if (!on('MIGRATE_ON_BUILD') && !on('SEED_ON_BUILD')) process.exit(0)

if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL is not set — add it in the hosting panel’s environment variables.')
  process.exit(1)
}

const conn = await mysql.createConnection(process.env.DATABASE_URL)
try {
  await conn.query("SET time_zone = '+00:00'")
  console.log('▶ Applying database migrations…')
  await migrate(drizzle(conn), { migrationsFolder: './drizzle' })
  console.log('✓ Database is up to date')
} catch (err) {
  console.error('✗ Migration failed:', err.message)
  process.exit(1)
} finally {
  await conn.end()
}

if (on('SEED_ON_BUILD')) {
  console.log('▶ Seeding (SEED_ON_BUILD=true — turn this off after the first deploy)…')
  const r = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', './server/db/seed.ts'], { stdio: 'inherit', env: process.env })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
