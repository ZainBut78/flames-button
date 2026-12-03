import { describe, expect, it } from 'vitest'
import { newOrderNumber, newTrackingToken } from '@/server/lib/ids'
import { assertPence, formatGBP, multiplyPence, sumPence } from '@/server/lib/money'

describe('money', () => {
  it('formats pence as GBP', () => {
    expect(formatGBP(649)).toBe('£6.49')
    expect(formatGBP(123456)).toBe('£1,234.56')
    expect(formatGBP(0)).toBe('£0.00')
  })
  it('refuses floats and negatives', () => {
    expect(() => assertPence(6.49)).toThrow()
    expect(() => assertPence(-1)).toThrow()
    expect(() => multiplyPence(100, 1.5)).toThrow()
  })
  it('adds and multiplies exactly', () => {
    expect(sumPence([10, 20, 30])).toBe(60)
    expect(multiplyPence(959, 3)).toBe(2877)
  })
})

describe('ids', () => {
  it('order numbers are FB- + 6 unambiguous characters', () => {
    for (let i = 0; i < 200; i++) expect(newOrderNumber()).toMatch(/^FB-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{6}$/)
  })
  it('tracking tokens are 43-char base64url and unique', () => {
    const tokens = new Set(Array.from({ length: 200 }, newTrackingToken))
    expect(tokens.size).toBe(200)
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })
})
