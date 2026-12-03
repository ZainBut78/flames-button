import { sql } from 'drizzle-orm'
import { connection } from 'next/server'
import { db } from '@/server/db/client'

// Uptime check: is the app up and can it reach MySQL?
export async function GET() {
  await connection()
  const started = Date.now()
  try {
    await db().execute(sql`SELECT 1`)
    return Response.json({ status: 'ok', db: 'ok', dbLatencyMs: Date.now() - started }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return Response.json({ status: 'degraded', db: 'unreachable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
