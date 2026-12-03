import { describe, expect, it } from 'vitest'
import { priceCart, type CatalogProduct } from '@/server/services/pricing'

const spice = { id: 10, name: 'Spice level', minSelect: 1, maxSelect: 1, modifiers: [{ id: 101, name: 'Mild', priceDeltaPence: 0 }, { id: 102, name: 'Hot', priceDeltaPence: 0 }] }
const meal = { id: 20, name: 'Make it a meal', minSelect: 0, maxSelect: 1, modifiers: [{ id: 201, name: 'Meal', priceDeltaPence: 250 }] }
const extras = { id: 30, name: 'Extras', minSelect: 0, maxSelect: 2, modifiers: [{ id: 301, name: 'Cheese', priceDeltaPence: 60 }, { id: 302, name: 'Jalapeños', priceDeltaPence: 50 }, { id: 303, name: 'Hash brown', priceDeltaPence: 90 }] }

const catalog = new Map<number, CatalogProduct>([
  [1, { id: 1, name: 'Zinger', pricePence: 649, isAvailable: true, modifierGroups: [meal, spice, extras] }],
  [2, { id: 2, name: 'Fries', pricePence: 299, isAvailable: true, modifierGroups: [] }],
  [3, { id: 3, name: 'Sold out', pricePence: 500, isAvailable: false, modifierGroups: [] }],
])

describe('priceCart', () => {
  it('prices base + modifiers × quantity, server-side', () => {
    const r = priceCart([{ productId: 1, quantity: 2, modifierIds: [301, 201, 102] }, { productId: 2, quantity: 1, modifierIds: [] }], catalog, null)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // Zinger 649 + meal 250 + cheese 60 = 959 × 2 = 1918; fries 299
    expect(r.cart.lines[0]).toMatchObject({ unitPricePence: 959, lineTotalPence: 1918 })
    expect(r.cart.subtotalPence).toBe(2217)
    expect(r.cart.totalPence).toBe(2217)
    // modifiers are ordered by group order on the product, not by request order
    expect(r.cart.lines[0].modifiers.map((m) => m.modifierName)).toEqual(['Meal', 'Hot', 'Cheese'])
  })

  it('adds the delivery fee and checks the minimum against the subtotal only', () => {
    const r = priceCart([{ productId: 2, quantity: 3, modifierIds: [] }], catalog, { feePence: 199, minOrderPence: 1000 })
    expect(r.ok && r.cart).toMatchObject({ subtotalPence: 897, deliveryFeePence: 199, totalPence: 1096, meetsMinimum: false })
    const r2 = priceCart([{ productId: 2, quantity: 4, modifierIds: [] }], catalog, { feePence: 199, minOrderPence: 1000 })
    expect(r2.ok && r2.cart.meetsMinimum).toBe(true)
  })

  it('requires required groups', () => {
    const r = priceCart([{ productId: 1, quantity: 1, modifierIds: [] }], catalog, null)
    expect(r).toEqual({ ok: false, issues: [{ code: 'MODIFIER_REQUIRED', line: 0, groupId: 10, groupName: 'Spice level', min: 1 }] })
  })

  it('enforces max per group', () => {
    const r = priceCart([{ productId: 1, quantity: 1, modifierIds: [101, 301, 302, 303] }], catalog, null)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.issues).toContainEqual({ code: 'MODIFIER_TOO_MANY', line: 0, groupId: 30, groupName: 'Extras', max: 2 })
    const r2 = priceCart([{ productId: 1, quantity: 1, modifierIds: [101, 102] }], catalog, null)
    expect(!r2.ok && r2.issues[0].code).toBe('MODIFIER_TOO_MANY')
  })

  it('rejects modifiers that do not belong to the product', () => {
    const r = priceCart([{ productId: 2, quantity: 1, modifierIds: [201] }], catalog, null)
    expect(!r.ok && r.issues).toEqual([{ code: 'MODIFIER_INVALID', line: 0, modifierId: 201 }])
  })

  it('rejects duplicate modifiers (no double-charging tricks)', () => {
    const r = priceCart([{ productId: 1, quantity: 1, modifierIds: [101, 301, 301] }], catalog, null)
    expect(!r.ok && r.issues).toContainEqual({ code: 'MODIFIER_DUPLICATE', line: 0, modifierId: 301 })
  })

  it('rejects unknown or sold-out products', () => {
    const r = priceCart([{ productId: 3, quantity: 1, modifierIds: [] }, { productId: 99, quantity: 1, modifierIds: [] }], catalog, null)
    expect(!r.ok && r.issues.map((i) => i.code)).toEqual(['PRODUCT_UNAVAILABLE', 'PRODUCT_UNAVAILABLE'])
  })

  it('rejects bad quantities and empty carts', () => {
    expect(priceCart([], catalog, null)).toEqual({ ok: false, issues: [{ code: 'EMPTY_CART' }] })
    for (const quantity of [0, -1, 1.5, 51]) {
      const r = priceCart([{ productId: 2, quantity, modifierIds: [] }], catalog, null)
      expect(!r.ok && r.issues[0].code).toBe('INVALID_QUANTITY')
    }
  })

  it('caps the number of lines', () => {
    const lines = Array.from({ length: 31 }, () => ({ productId: 2, quantity: 1, modifierIds: [] }))
    expect(priceCart(lines, catalog, null)).toEqual({ ok: false, issues: [{ code: 'TOO_MANY_LINES', max: 30 }] })
  })

  it('trims notes and drops empty ones', () => {
    const r = priceCart([{ productId: 2, quantity: 1, modifierIds: [], notes: '  extra salt  ' }, { productId: 2, quantity: 1, modifierIds: [], notes: '   ' }], catalog, null)
    expect(r.ok && r.cart.lines.map((l) => l.notes)).toEqual(['extra salt', null])
  })
})
