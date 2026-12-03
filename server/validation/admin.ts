import { z } from 'zod'
import { ROLES } from '@/server/db/schema/auth'
import { ALLERGENS } from '@/server/db/schema/menu'
import { FULFILMENTS, ORDER_STATUSES, PAYMENT_METHODS } from '@/server/db/schema/orders'
import { normaliseZonePrefix } from '@/server/lib/postcode'
import { cursorParam, idParam, limitParam, slug, ukPhone, ukPostcode } from './common'

const penceField = z.int().min(0).max(1_000_000)

// ── Orders ──
export const adminOrdersQuery = z.object({
  branchId: idParam.optional(),
  status: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((x) => x.trim()) : undefined))
    .pipe(z.array(z.enum(ORDER_STATUSES)).optional()),
  since: z.iso.datetime({ offset: true }).optional().transform((s) => (s ? new Date(s) : undefined)),
  q: z.string().trim().max(120).optional(),
  /** Local (Europe/London) dates, inclusive. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  fulfilment: z.enum(FULFILMENTS).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  /** `items` adds each order's lines (kitchen board) */
  expand: z.enum(['items']).optional(),
  cursor: cursorParam,
  limit: limitParam,
})

/** Reports / exports: local date range, max ~13 months. */
export const reportRangeQuery = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    branchId: idParam.optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { path: ['to'], message: '"to" must be on or after "from"' })
  .refine((v) => !v.from || !v.to || (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 400, { path: ['to'], message: 'Range can be at most 400 days' })

export const changeStatusSchema = z.object({
  to: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(255).optional().nullable(),
})

export const refundSchema = z.object({
  amountPence: z.int().positive().optional(),
  reason: z.string().trim().min(3).max(200),
})

// ── Menu ──
export const categoryCreate = z.object({
  name: z.string().trim().min(1).max(80),
  slug,
  sortOrder: z.int().default(0),
  isActive: z.boolean().default(true),
})
export const categoryUpdate = categoryCreate.partial().strict()

export const productCreate = z.object({
  categoryId: z.int().positive(),
  name: z.string().trim().min(1).max(120),
  slug,
  description: z.string().trim().max(500).default(''),
  pricePence: penceField,
  /** A site path ("/uploads/…", "/food/…") or an https URL — never javascript:/data: etc. */
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .refine((s) => /^\/(?!\/)[A-Za-z0-9/_.-]+$/.test(s) || /^https:\/\/[^\s"'<>]+$/.test(s), 'Use an uploaded image path or an https:// URL')
    .nullable()
    .optional(),
  tag: z.string().trim().max(30).nullable().optional(),
  calories: z.int().min(0).max(10_000).nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.int().default(0),
  allergens: z.array(z.enum(ALLERGENS)).max(14).default([]),
  modifierGroupIds: z.array(z.int().positive()).max(20).default([]),
})
export const productUpdate = productCreate
  .partial()
  .extend({ allergens: z.array(z.enum(ALLERGENS)).max(14).optional(), modifierGroupIds: z.array(z.int().positive()).max(20).optional() })
  .strict()

const groupShape = z.object({
  name: z.string().trim().min(1).max(80),
  minSelect: z.int().min(0).max(20).default(0),
  maxSelect: z.int().min(1).max(20).default(1),
})
export const modifierGroupCreate = groupShape.refine((g) => g.minSelect <= g.maxSelect, { path: ['minSelect'], message: 'Min must not exceed max' })
export const modifierGroupUpdate = groupShape.partial().strict()

export const modifierCreate = z.object({
  groupId: z.int().positive(),
  name: z.string().trim().min(1).max(80),
  priceDeltaPence: penceField.default(0),
  isActive: z.boolean().default(true),
  sortOrder: z.int().default(0),
})
export const modifierUpdate = modifierCreate.omit({ groupId: true }).partial().strict()

export const availabilitySchema = z.object({ productId: z.int().positive(), isAvailable: z.boolean() })

// ── Branches ──
export const branchCreate = z.object({
  slug,
  name: z.string().trim().min(1).max(120),
  phone: ukPhone,
  email: z.email().max(255).nullable().optional(),
  line1: z.string().trim().min(1).max(120),
  line2: z.string().trim().max(120).nullable().optional(),
  city: z.string().trim().min(1).max(80),
  postcode: ukPostcode,
  lat: z.string().regex(/^-?\d{1,3}\.\d{1,6}$/).nullable().optional(),
  lng: z.string().regex(/^-?\d{1,3}\.\d{1,6}$/).nullable().optional(),
  isActive: z.boolean().default(true),
  acceptsDelivery: z.boolean().default(true),
  acceptsCollection: z.boolean().default(true),
  acceptingOrders: z.boolean().default(true),
  prepTimeMinutes: z.int().min(5).max(180).default(20),
})
export const branchUpdate = branchCreate.partial().strict()

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24h HH:MM')
export const hoursSchema = z.object({
  slots: z.array(z.object({ dayOfWeek: z.int().min(0).max(6), opensAt: hhmm, closesAt: hhmm })).max(28),
})

export const closureCreate = z.object({
  date: z.iso.date(),
  reason: z.string().trim().max(200).nullable().optional(),
})

const zonePrefix = z
  .string()
  .transform((s, ctx) => {
    const n = normaliseZonePrefix(s)
    if (!n) ctx.addIssue({ code: 'custom', message: 'Use an area (M), outward code (M14) or sector (M14 5)' })
    return n ?? ''
  })
export const zoneCreate = z.object({
  postcodePrefix: zonePrefix,
  feePence: penceField,
  minOrderPence: penceField.default(0),
  etaMinutes: z.int().min(5).max(180).default(30),
  isActive: z.boolean().default(true),
})
export const zoneUpdate = zoneCreate.partial().strict()

// ── Users ──
export const usersQuery = z.object({
  q: z.string().trim().max(120).optional(),
  role: z.enum(ROLES).optional(),
  cursor: z.iso.datetime({ offset: true }).optional(),
  limit: limitParam,
})
export const roleSchema = z.object({ role: z.enum(ROLES) })
export const userBranchesSchema = z.object({ branchIds: z.array(z.int().positive()).max(50) })
export const banSchema = z.object({ banned: z.boolean() })
export const inviteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(255),
  role: z.enum(['staff', 'manager', 'admin']),
  branchIds: z.array(z.int().positive()).max(50).default([]),
})

// ── Misc ──
export const reorderSchema = z.object({ ids: z.array(z.int().positive()).min(1).max(500) })
export const acceptingSchema = z.object({ acceptingOrders: z.boolean() })
export const emailsQuery = z.object({
  status: z.enum(['pending', 'sending', 'sent', 'failed']).optional(),
  to: z.string().trim().max(255).optional(),
  cursor: cursorParam,
  limit: limitParam,
})

export const auditQuery = z.object({
  entityType: z.string().trim().max(40).optional(),
  entityId: z.string().trim().max(64).optional(),
  cursor: cursorParam,
  limit: limitParam,
})
