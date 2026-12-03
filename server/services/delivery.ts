import 'server-only'
import { and, eq, inArray } from 'drizzle-orm'
import type { DbOrTx } from '@/server/db/client'
import { deliveryZones } from '@/server/db/schema/branches'
import { matchZone, parsePostcode, zoneCandidates, type ParsedPostcode } from '@/server/lib/postcode'

export type ResolvedZone = { id: number; postcodePrefix: string; feePence: number; minOrderPence: number; etaMinutes: number }

/** Most specific active delivery zone for a postcode at a branch, or null if out of area. */
export async function resolveDeliveryZone(conn: DbOrTx, branchId: number, postcode: ParsedPostcode): Promise<ResolvedZone | null> {
  const candidates = zoneCandidates(postcode)
  const zones = await conn
    .select({
      id: deliveryZones.id,
      postcodePrefix: deliveryZones.postcodePrefix,
      feePence: deliveryZones.feePence,
      minOrderPence: deliveryZones.minOrderPence,
      etaMinutes: deliveryZones.etaMinutes,
    })
    .from(deliveryZones)
    .where(and(eq(deliveryZones.branchId, branchId), eq(deliveryZones.isActive, true), inArray(deliveryZones.postcodePrefix, candidates)))
  return matchZone(postcode, zones)
}

export { parsePostcode }
