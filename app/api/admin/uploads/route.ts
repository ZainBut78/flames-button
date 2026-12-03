import { db } from '@/server/db/client'
import { adminRoute, created } from '@/server/lib/admin-route'
import { AppError } from '@/server/lib/errors'
import { audit } from '@/server/services/audit'
import { MAX_UPLOAD_BYTES, saveImage } from '@/server/services/uploads'

// POST /api/admin/uploads  (multipart/form-data, field "file") → { url: "/uploads/<id>.webp" }
// Then set that url as a product's imageUrl. JPEG/PNG/WebP up to 2 MB; type is checked from the bytes.
export const POST = adminRoute('menu:edit', async ({ request, meta }) => {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new AppError('VALIDATION', 'Images must be 2 MB or smaller')
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    throw new AppError('VALIDATION', 'Send the image as multipart/form-data with a "file" field')
  }
  const file = form.get('file')
  if (!(file instanceof File)) throw new AppError('VALIDATION', 'Missing "file"', { fields: { file: ['Choose an image'] } })
  const saved = await saveImage(file)
  await audit(db(), { actorUserId: meta.actor.id, action: 'upload.create', entityType: 'upload', entityId: saved.url, meta: { bytes: saved.bytes, type: saved.type }, ip: meta.ip })
  return created(saved)
})
