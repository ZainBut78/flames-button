import { adminRoute, created } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { createModifier } from '@/server/services/admin-menu'
import { modifierCreate } from '@/server/validation/admin'

export const POST = adminRoute('menu:edit', async ({ request, meta }) =>
  created(await createModifier(await parseJson(request, modifierCreate), meta)),
)
