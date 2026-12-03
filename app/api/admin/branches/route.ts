import { adminRoute, created } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { createBranch, listBranchesAdmin } from '@/server/services/admin-branches'
import { branchCreate } from '@/server/validation/admin'

// Staff see the branches they work at; admins see all.
export const GET = adminRoute('orders:view_branch', async ({ meta }) => ({ branches: await listBranchesAdmin(meta.actor) }))

// Opening a new branch is admin-only.
export const POST = adminRoute('branches:create', async ({ request, meta }) =>
  created(await createBranch(await parseJson(request, branchCreate), meta)),
)
