/**
 * Money is always an integer number of pence. £6.49 === 649.
 * Never use floats for money anywhere in the backend.
 */
export type Pence = number

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function formatGBP(pence: Pence): string {
  return gbp.format(pence / 100)
}

export function assertPence(value: number, label = 'amount'): Pence {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of pence, got ${value}`)
  }
  return value
}

export function sumPence(values: readonly Pence[]): Pence {
  let total = 0
  for (const v of values) total += assertPence(v)
  return assertPence(total, 'total')
}

export function multiplyPence(unit: Pence, quantity: number): Pence {
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new RangeError(`invalid quantity ${quantity}`)
  return assertPence(assertPence(unit) * quantity)
}
