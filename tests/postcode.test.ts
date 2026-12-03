import { describe, expect, it } from 'vitest'
import { matchZone, normaliseZonePrefix, parsePostcode } from '@/server/lib/postcode'

describe('parsePostcode', () => {
  it.each([
    ['m14 5tq', 'M14 5TQ', 'M', 'M14', 'M14 5'],
    ['M145TQ', 'M14 5TQ', 'M', 'M14', 'M14 5'],
    ['  sw1a 1aa ', 'SW1A 1AA', 'SW', 'SW1A', 'SW1A 1'],
    ['EC1A1BB', 'EC1A 1BB', 'EC', 'EC1A', 'EC1A 1'],
    ['B1 1AA', 'B1 1AA', 'B', 'B1', 'B1 1'],
    ['GIR 0AA', 'GIR 0AA', 'GIR', 'GIR', 'GIR 0'],
  ])('%s → %s', (input, normalised, area, outward, sector) => {
    expect(parsePostcode(input)).toMatchObject({ normalised, area, outward, sector })
  })

  it.each(['', 'M14', '12345', 'ABC 123', 'M14 5T', 'M14 5TQQ', 'Q1 1AA1'])('rejects %j', (input) => {
    expect(parsePostcode(input)).toBeNull()
  })
})

describe('normaliseZonePrefix', () => {
  it('accepts area, outward and sector', () => {
    expect(normaliseZonePrefix('m')).toBe('M')
    expect(normaliseZonePrefix('m14')).toBe('M14')
    expect(normaliseZonePrefix('m14 5')).toBe('M14 5')
    expect(normaliseZonePrefix('M145')).toBe('M14 5')
  })
  it('rejects nonsense', () => {
    expect(normaliseZonePrefix('M14 5TQ')).toBeNull()
    expect(normaliseZonePrefix('123')).toBeNull()
  })
})

describe('matchZone', () => {
  const zones = [
    { postcodePrefix: 'M', fee: 'area' },
    { postcodePrefix: 'M1', fee: 'district' },
    { postcodePrefix: 'M14 5', fee: 'sector' },
  ]
  it('picks the most specific zone', () => {
    expect(matchZone(parsePostcode('M14 5TQ')!, zones)?.fee).toBe('sector')
    expect(matchZone(parsePostcode('M1 1AA')!, zones)?.fee).toBe('district')
  })
  it('never lets M1 match M14', () => {
    expect(matchZone(parsePostcode('M14 6AB')!, zones)?.fee).toBe('area')
    expect(matchZone(parsePostcode('M14 6AB')!, zones.slice(1))).toBeNull()
  })
})
