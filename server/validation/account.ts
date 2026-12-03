import { z } from 'zod'
import { addressSchema, personName, ukPhone } from './common'

export const updateProfileSchema = z
  .object({
    name: personName.optional(),
    phone: ukPhone.nullable().optional(),
    marketingOptIn: z.boolean().optional(),
  })
  .strict()

export const createAddressSchema = addressSchema.extend({
  label: z.string().trim().max(40).optional().nullable(),
  isDefault: z.boolean().optional(),
})

export const updateAddressSchema = createAddressSchema.partial().strict()
