import { multiplyPence, sumPence, type Pence } from '@/server/lib/money'

/**
 * Pure cart pricing (no DB, no I/O) so it can be exhaustively unit-tested.
 * The server ALWAYS prices from its own catalogue; client prices are ignored.
 */

export const MAX_LINES = 30
export const MAX_QTY_PER_LINE = 50

export type CartLineInput = {
  productId: number
  quantity: number
  modifierIds: number[]
  notes?: string | null
}

export type CatalogModifier = { id: number; name: string; priceDeltaPence: Pence }
export type CatalogGroup = { id: number; name: string; minSelect: number; maxSelect: number; modifiers: CatalogModifier[] }
export type CatalogProduct = {
  id: number
  name: string
  pricePence: Pence
  /** active, not deleted, and not sold out at this branch */
  isAvailable: boolean
  modifierGroups: CatalogGroup[]
}

export type PricedModifier = { modifierId: number; groupName: string; modifierName: string; priceDeltaPence: Pence }
export type PricedLine = {
  productId: number
  productName: string
  quantity: number
  unitPricePence: Pence
  lineTotalPence: Pence
  notes: string | null
  modifiers: PricedModifier[]
}

export type CartIssue =
  | { code: 'EMPTY_CART' }
  | { code: 'TOO_MANY_LINES'; max: number }
  | { code: 'INVALID_QUANTITY'; line: number }
  | { code: 'PRODUCT_UNAVAILABLE'; line: number; productId: number }
  | { code: 'MODIFIER_INVALID'; line: number; modifierId: number }
  | { code: 'MODIFIER_DUPLICATE'; line: number; modifierId: number }
  | { code: 'MODIFIER_REQUIRED'; line: number; groupId: number; groupName: string; min: number }
  | { code: 'MODIFIER_TOO_MANY'; line: number; groupId: number; groupName: string; max: number }

export type DeliveryCharge = { feePence: Pence; minOrderPence: Pence }

export type PricedCart = {
  lines: PricedLine[]
  subtotalPence: Pence
  deliveryFeePence: Pence
  discountPence: Pence
  totalPence: Pence
  minOrderPence: Pence
  meetsMinimum: boolean
}

export type PriceResult = { ok: true; cart: PricedCart } | { ok: false; issues: CartIssue[] }

export function priceCart(
  input: readonly CartLineInput[],
  catalog: ReadonlyMap<number, CatalogProduct>,
  delivery: DeliveryCharge | null,
): PriceResult {
  const issues: CartIssue[] = []
  if (input.length === 0) return { ok: false, issues: [{ code: 'EMPTY_CART' }] }
  if (input.length > MAX_LINES) return { ok: false, issues: [{ code: 'TOO_MANY_LINES', max: MAX_LINES }] }

  const lines: PricedLine[] = []

  input.forEach((line, index) => {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_QTY_PER_LINE) {
      issues.push({ code: 'INVALID_QUANTITY', line: index })
      return
    }
    const product = catalog.get(line.productId)
    if (!product || !product.isAvailable) {
      issues.push({ code: 'PRODUCT_UNAVAILABLE', line: index, productId: line.productId })
      return
    }

    // Map each modifier to its group (only groups attached to this product count).
    const owner = new Map<number, { group: CatalogGroup; modifier: CatalogModifier }>()
    for (const group of product.modifierGroups) for (const m of group.modifiers) owner.set(m.id, { group, modifier: m })

    const seen = new Set<number>()
    const chosen: { group: CatalogGroup; modifier: CatalogModifier }[] = []
    let lineOk = true
    for (const id of line.modifierIds) {
      if (seen.has(id)) {
        issues.push({ code: 'MODIFIER_DUPLICATE', line: index, modifierId: id })
        lineOk = false
        continue
      }
      seen.add(id)
      const hit = owner.get(id)
      if (!hit) {
        issues.push({ code: 'MODIFIER_INVALID', line: index, modifierId: id })
        lineOk = false
        continue
      }
      chosen.push(hit)
    }

    for (const group of product.modifierGroups) {
      const count = chosen.filter((c) => c.group.id === group.id).length
      if (count < group.minSelect) {
        issues.push({ code: 'MODIFIER_REQUIRED', line: index, groupId: group.id, groupName: group.name, min: group.minSelect })
        lineOk = false
      }
      if (count > group.maxSelect) {
        issues.push({ code: 'MODIFIER_TOO_MANY', line: index, groupId: group.id, groupName: group.name, max: group.maxSelect })
        lineOk = false
      }
    }
    if (!lineOk) return

    // Stable order: by group order on the product, then modifier order.
    const groupOrder = new Map(product.modifierGroups.map((g, i) => [g.id, i]))
    chosen.sort(
      (a, b) =>
        groupOrder.get(a.group.id)! - groupOrder.get(b.group.id)! ||
        a.group.modifiers.indexOf(a.modifier) - b.group.modifiers.indexOf(b.modifier),
    )

    const unit = sumPence([product.pricePence, ...chosen.map((c) => c.modifier.priceDeltaPence)])
    lines.push({
      productId: product.id,
      productName: product.name,
      quantity: line.quantity,
      unitPricePence: unit,
      lineTotalPence: multiplyPence(unit, line.quantity),
      notes: line.notes?.trim() ? line.notes.trim() : null,
      modifiers: chosen.map((c) => ({
        modifierId: c.modifier.id,
        groupName: c.group.name,
        modifierName: c.modifier.name,
        priceDeltaPence: c.modifier.priceDeltaPence,
      })),
    })
  })

  if (issues.length) return { ok: false, issues }

  const subtotal = sumPence(lines.map((l) => l.lineTotalPence))
  const fee = delivery?.feePence ?? 0
  const minOrder = delivery?.minOrderPence ?? 0
  const discount = 0 // promo codes are v1.1; the column already exists
  return {
    ok: true,
    cart: {
      lines,
      subtotalPence: subtotal,
      deliveryFeePence: fee,
      discountPence: discount,
      totalPence: sumPence([subtotal, fee]) - discount,
      minOrderPence: minOrder,
      // The minimum applies to food (subtotal), not the delivery fee.
      meetsMinimum: subtotal >= minOrder,
    },
  }
}
