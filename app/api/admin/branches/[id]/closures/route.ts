import { adminRoute, created, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { addClosure, listClosures } from '@/server/services/admin-branches'
import { closureCreate } from '@/server/validation/admin'

// Upcoming whole-day closures (bank holidays etc.).
export const GET = adminRoute<{ id: string }>('orders:view_branch', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return { closures: await listClosures(meta.actor, id) }
})

// POST { date: "2026-12-25", reason? }
export const POST = adminRoute<{ id: string }>('branches:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return created(await addClosure(id, await parseJson(request, closureCreate), meta))
})
