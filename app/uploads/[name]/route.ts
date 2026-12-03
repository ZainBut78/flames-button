import { errorResponse } from '@/server/lib/http'
import { readImage } from '@/server/services/uploads'
import { connection } from 'next/server'

// GET /uploads/<id>.<ext> — uploaded product images. Names are random and never reused, so cache forever.
export async function GET(_request: Request, ctx: { params: Promise<{ name: string }> }) {
  await connection()
  try {
    const { name } = await ctx.params
    const img = await readImage(name)
    return new Response(new Uint8Array(img.body), {
      headers: {
        'Content-Type': img.type,
        'Content-Length': String(img.size),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    })
  } catch (err) {
    return errorResponse(err)
  }
}
