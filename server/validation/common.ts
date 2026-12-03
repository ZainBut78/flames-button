import { z } from 'zod'
import { isValidPostcode } from '@/server/lib/postcode'

export const idParam = z.coerce.number().int().positive()

export const ukPhone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number')
  .transform((s) => s.replace(/[\s()-]/g, ''))
  .refine((s) => s.replace(/^\+/, '').length >= 10 && s.replace(/^\+/, '').length <= 15, 'Enter a valid phone number')

export const ukPostcode = z
  .string()
  .trim()
  .max(10)
  .refine(isValidPostcode, 'Enter a valid UK postcode')

export const personName = z.string().trim().min(1, 'Required').max(120)
export const email = z.email('Enter a valid email address').max(255).transform((s) => s.toLowerCase())

export const addressSchema = z.object({
  line1: z.string().trim().min(1, 'Required').max(120),
  line2: z.string().trim().max(120).optional().nullable(),
  city: z.string().trim().min(1, 'Required').max(80),
  postcode: ukPostcode,
  instructions: z.string().trim().max(300).optional().nullable(),
})

/** Opaque keyset cursor (an id). */
export const cursorParam = z.coerce.number().int().positive().optional()
export const limitParam = z.coerce.number().int().min(1).max(100).default(25)

export const slug = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes')
