import { z } from 'zod'
import { FULFILMENTS, PAYMENT_METHODS } from '@/server/db/schema/orders'
import { MAX_LINES, MAX_QTY_PER_LINE } from '@/server/services/pricing'
import { addressSchema, email, personName, ukPhone, ukPostcode } from './common'

export const cartLineSchema = z.object({
  productId: z.int().positive(),
  quantity: z.int().min(1).max(MAX_QTY_PER_LINE),
  modifierIds: z.array(z.int().positive()).max(20).default([]),
  notes: z.string().trim().max(200).optional().nullable(),
})

const base = {
  branchId: z.int().positive(),
  fulfilment: z.enum(FULFILMENTS),
  items: z.array(cartLineSchema).min(1, 'Your bag is empty').max(MAX_LINES),
  /** ISO date-time; omit for ASAP. */
  scheduledFor: z.iso.datetime({ offset: true }).optional().nullable(),
}

export const quoteSchema = z
  .object({ ...base, postcode: ukPostcode.optional() })
  .refine((v) => v.fulfilment !== 'delivery' || !!v.postcode, { path: ['postcode'], message: 'Postcode is required for delivery' })

export const placeOrderSchema = z
  .object({
    ...base,
    /** Client-generated per checkout attempt (e.g. crypto.randomUUID()). Retries reuse it. */
    idempotencyKey: z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/),
    paymentMethod: z.enum(PAYMENT_METHODS),
    customer: z.object({ name: personName, email, phone: ukPhone }),
    address: addressSchema.optional(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((v) => v.fulfilment !== 'delivery' || !!v.address, { path: ['address'], message: 'Delivery address is required' })

export type QuoteInput = z.infer<typeof quoteSchema>
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>
