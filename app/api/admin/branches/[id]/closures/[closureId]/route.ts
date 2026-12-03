import { adminRoute, branchClosureParams, parseParams } from '@/server/lib/admin-route'
import { removeClosure } from '@/server/services/admin-branches'

export const DELETE = adminRoute<{ id: string; closureId: string }>('branches:edit', async ({ params, meta }) => {
  const { id, closureId } = await parseParams(params, branchClosureParams)
  await removeClosure(id, closureId, meta)
  return { deleted: true }
})
