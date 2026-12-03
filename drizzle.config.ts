import { defineConfig } from 'drizzle-kit'

// drizzle-kit runs outside Next.js, so load .env ourselves (Node 21+).
try {
  process.loadEnvFile('.env')
} catch {
  // no .env file — rely on the real environment
}

export default defineConfig({
  dialect: 'mysql',
  schema: './server/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'mysql://root@localhost:3306/flames_burton' },
  strict: true,
  verbose: true,
})
