// Creates the database named in DATABASE_URL (utf8mb4) if it doesn't exist.
// Usage: corepack pnpm db:create
import mysql from 'mysql2/promise'

try {
  process.loadEnvFile('.env')
} catch {
  // rely on the real environment
}

const url = new URL(process.env.DATABASE_URL ?? '')
const name = decodeURIComponent(url.pathname.slice(1))
if (!/^[A-Za-z0-9_]+$/.test(name)) {
  console.error(`✗ Invalid database name in DATABASE_URL: "${name}"`)
  process.exit(1)
}
url.pathname = '/'

try {
  const conn = await mysql.createConnection(url.toString())
  const [[{ v }]] = await conn.query('SELECT VERSION() AS v')
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  console.log(`✓ MySQL ${v} — database "${name}" is ready`)
  await conn.end()
} catch (err) {
  console.error(`✗ Could not connect to MySQL: ${err.code ?? ''} ${err.message}`)
  process.exit(1)
}
