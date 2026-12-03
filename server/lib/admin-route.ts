import 'server-only'
import { z } from 'zod'
import type { CurrentUser } from '@/server/auth/session'
import { requirePermission } from '@/server/auth/session'
import type { Permission } from '@/server/auth/permissions'
import { idParam } from '@/server/validation/common'
import { parseParams, route } from './http'
import { clientIp } from './rate-limit'

export type AdminCtx<P> = { params: Promise<P> }
export type Meta = { actor: CurrentUser; ip: string | null }

/**
 * Route handler that requires a permission and hands the handler the
 * actor + IP for audit logging. Branch scoping is enforced in the services.
 */
export function adminRoute<P = Record<string, never>>(
  permission: Permission,
  handler: (args: { request: Request; params: Promise<P>; meta: Meta }) => Promise<unknown>,
) {
  return route(async (request: Request, ctx: AdminCtx<P>) => {
    const actor = await requirePermission(permission)
    return handler({ request, params: ctx?.params, meta: { actor, ip: clientIp(request.headers) } })
  })
}

export const idParams = z.object({ id: idParam })
export const branchZoneParams = z.object({ id: idParam, zoneId: idParam })
export const branchClosureParams = z.object({ id: idParam, closureId: idParam })
export const orderNumberParams = z.object({ orderNumber: z.string().regex(/^FB-[0-9A-Z]{6}$/) })
export const userIdParams = z.object({ id: z.string().min(1).max(36) })

export { parseParams }

export const created = (body: unknown) => Response.json(body, { status: 201, headers: { 'Cache-Control': 'no-store' } })
