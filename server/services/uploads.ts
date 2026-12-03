import 'server-only'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { AppError, notFound } from '@/server/lib/errors'

/**
 * Product images. Stored OUTSIDE /public (Next only serves files that existed
 * at build time from there) and served by /uploads/[name]. In production Nginx
 * can serve the same folder directly — see the runbook.
 */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024
const NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/

const TYPES = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const
type Ext = keyof typeof TYPES

let warned = false

/**
 * Where uploaded photos are kept. In production set UPLOAD_DIR to a folder OUTSIDE the app:
 * hosts like Hostinger replace the app folder on every deploy, which would delete the photos.
 */
export function uploadDir() {
  if (!process.env.UPLOAD_DIR && process.env.NODE_ENV === 'production' && !warned) {
    warned = true
    console.warn('[uploads] UPLOAD_DIR is not set — photos are saved inside the app folder and may be lost on the next deploy.')
  }
  // Runtime data folder, not part of the bundle — tell Turbopack not to trace it.
  return path.resolve(process.env.UPLOAD_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), 'storage', 'uploads'))
}

/** Detect the real image type from its first bytes — never trust the filename or Content-Type. */
export function sniffImage(bytes: Uint8Array): Ext | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg'
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return 'png'
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  )
    return 'webp'
  return null
}

export async function saveImage(file: File): Promise<{ url: string; bytes: number; type: string }> {
  if (file.size === 0) throw new AppError('VALIDATION', 'The file is empty', { fields: { file: ['The file is empty'] } })
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError('VALIDATION', 'Images must be 2 MB or smaller', { fields: { file: ['Images must be 2 MB or smaller'] } })
  const bytes = new Uint8Array(await file.arrayBuffer())
  const ext = sniffImage(bytes)
  if (!ext) throw new AppError('VALIDATION', 'Upload a JPEG, PNG or WebP image', { fields: { file: ['Upload a JPEG, PNG or WebP image'] } })
  const name = `${randomBytes(16).toString('hex')}.${ext}`
  await mkdir(uploadDir(), { recursive: true })
  await writeFile(path.join(uploadDir(), name), bytes, { flag: 'wx' })
  return { url: `/uploads/${name}`, bytes: bytes.length, type: TYPES[ext] }
}

export async function readImage(name: string): Promise<{ body: Buffer; type: string; size: number }> {
  const m = NAME.exec(name)
  if (!m) throw notFound('File') // also blocks ../ path traversal
  const file = path.join(uploadDir(), name)
  try {
    const info = await stat(file)
    return { body: await readFile(file), type: TYPES[m[1] as Ext], size: info.size }
  } catch {
    throw notFound('File')
  }
}
