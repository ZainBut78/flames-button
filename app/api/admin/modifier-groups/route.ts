import { adminRoute, created } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { createModifierGroup, listModifierGroups } from '@/server/services/admin-menu'
import { modifierGroupCreate } from '@/server/validation/admin'

export const GET = adminRoute('menu:edit', async () => ({ modifierGroups: await listModifierGroups() }))

export const POST = adminRoute('menu:edit', async ({ request, meta }) =>
  created(await createModifierGroup(await parseJson(request, modifierGroupCreate), meta)),
)
