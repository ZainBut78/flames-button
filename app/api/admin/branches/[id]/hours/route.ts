import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { getOpeningHours, replaceOpeningHours } from '@/server/services/admin-branches'
import { hoursSchema } from '@/server/validation/admin'

export const GET = adminRoute<{ id: string }>('orders:view_branch', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return { hours: await getOpeningHours(meta.actor, id) }
})

// PUT /api/admin/branches/:id/hours { slots: [{ dayOfWeek: 0-6 (Mon-Sun), opensAt: "11:00", closesAt: "23:00" }] }
// Replaces the whole week. closesAt earlier than opensAt = open past midnight.
export const PUT = adminRoute<{ id: string }>('branches:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return { hours: await replaceOpeningHours(id, await parseJson(request, hoursSchema), meta) }
})
