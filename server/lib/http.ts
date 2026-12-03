import 'server-only'
import { unstable_rethrow } from 'next/navigation'
import { connection } from 'next/server'
import { z, ZodError, type ZodType } from 'zod'
import { isAllowedOrigin } from './env'
import { AppError } from './errors'

type Handler<C> = (request: Request, ctx: C) => Promise<unknown>

type RouteOptions = {
  /** Cache-Control for successful responses. Default: private, no-store. */
  cacheControl?: string
  /** Server-to-server endpoints (webhooks, cron) have no browser Origin to check. */
  skipOriginCheck?: boolean
}

function zodToAppError(err: ZodError) {
  const fields: Record<string, string[]> = {}
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_'
    ;(fields[key] ??= []).push(issue.message)
  }
  return new AppError('VALIDATION', 'Please check the highlighted fields', { fields })
}

/** Serializable error body — for Server Actions, which return values instead of Responses. */
export function errorBody(err: unknown) {
  unstable_rethrow(err)
  if (err instanceof AppError) return err.toJSON().error
  if (err instanceof ZodError) return zodToAppError(err).toJSON().error
  console.error('[action] unhandled error', err)
  return { code: 'INTERNAL' as const, message: 'Something went wrong. Please try again.' }
}

export function errorResponse(err: unknown): Response {
  const appErr =
    err instanceof AppError ? err : err instanceof ZodError ? zodToAppError(err) : null
  if (appErr) {
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
    const retryAfter = (appErr.details as { retryAfter?: number } | undefined)?.retryAfter
    if (appErr.code === 'RATE_LIMITED' && retryAfter) headers['Retry-After'] = String(retryAfter)
    return Response.json(appErr.toJSON(), { status: appErr.status, headers })
  }
  console.error('[api] unhandled error', err)
  return Response.json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Reject cross-site browser requests to state-changing endpoints. Session
 * cookies are SameSite=Lax already; this is defence in depth.
 */
function assertSameOrigin(request: Request) {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') return
  const origin = request.headers.get('origin')
  if (!origin) return // non-browser client
  if (!isAllowedOrigin(origin)) throw new AppError('FORBIDDEN', 'Cross-origin request blocked')
}

/** Wrap a Route Handler: origin check, JSON output, consistent errors. */
export function route<C = unknown>(handler: Handler<C>, opts: RouteOptions = {}) {
  return async (request: Request, ctx: C): Promise<Response> => {
    try {
      // API routes always run at request time — never prerendered at build.
      await connection()
      if (!opts.skipOriginCheck) assertSameOrigin(request)
      const out = await handler(request, ctx)
      if (out instanceof Response) return out
      return Response.json(out ?? { ok: true }, { headers: { 'Cache-Control': opts.cacheControl ?? 'private, no-store' } })
    } catch (err) {
      unstable_rethrow(err) // let Next.js handle its own control-flow errors
      return errorResponse(err)
    }
  }
}

export async function parseJson<T extends ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new AppError('VALIDATION', 'Request body must be valid JSON')
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw zodToAppError(parsed.error)
  return parsed.data
}

export function parseQuery<T extends ZodType>(request: Request, schema: T): z.output<T> {
  const params = Object.fromEntries(new URL(request.url).searchParams)
  const parsed = schema.safeParse(params)
  if (!parsed.success) throw zodToAppError(parsed.error)
  return parsed.data
}

export async function parseParams<T extends ZodType>(params: Promise<unknown>, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await params)
  if (!parsed.success) throw new AppError('NOT_FOUND', 'Not found')
  return parsed.data
}

export { zodToAppError }
