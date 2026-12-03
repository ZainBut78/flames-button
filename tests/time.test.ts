import { describe, expect, it } from 'vitest'
import { isOpenAt, localDateRange, localMidnightUtc, localParts, timeToMinutes, type OpeningSlot } from '@/server/lib/time'

// Mon–Thu & Sun 11:00–23:00, Fri & Sat 11:00–01:00 (past midnight)
const hours: OpeningSlot[] = [
  ...[0, 1, 2, 3, 6].map((d) => ({ dayOfWeek: d, opensAt: '11:00:00', closesAt: '23:00:00' })),
  ...[4, 5].map((d) => ({ dayOfWeek: d, opensAt: '11:00', closesAt: '01:00' })),
]

describe('localParts (Europe/London)', () => {
  it('uses GMT in winter', () => {
    // 2026-01-14 is a Wednesday
    expect(localParts(new Date('2026-01-14T12:30:00Z'))).toEqual({ date: '2026-01-14', dayOfWeek: 2, minutes: 12 * 60 + 30 })
  })
  it('uses BST in summer (UTC+1)', () => {
    expect(localParts(new Date('2026-07-15T22:30:00Z'))).toEqual({ date: '2026-07-15', dayOfWeek: 2, minutes: 23 * 60 + 30 })
  })
  it('rolls the date over at local midnight, not UTC midnight', () => {
    // 23:30 UTC on Sat 25 Jul = 00:30 BST on Sun 26 Jul
    expect(localParts(new Date('2026-07-25T23:30:00Z'))).toMatchObject({ date: '2026-07-26', dayOfWeek: 6, minutes: 30 })
  })
})

describe('isOpenAt', () => {
  it('open inside a normal slot, closed outside', () => {
    expect(isOpenAt(hours, [], new Date('2026-01-14T11:00:00Z'))).toBe(true) // Wed 11:00 GMT
    expect(isOpenAt(hours, [], new Date('2026-01-14T10:59:00Z'))).toBe(false)
    expect(isOpenAt(hours, [], new Date('2026-01-14T22:59:00Z'))).toBe(true)
    expect(isOpenAt(hours, [], new Date('2026-01-14T23:00:00Z'))).toBe(false) // closing time is exclusive
  })

  it('respects BST: 10:30 UTC in July is 11:30 local → open', () => {
    expect(isOpenAt(hours, [], new Date('2026-07-15T10:30:00Z'))).toBe(true)
    expect(isOpenAt(hours, [], new Date('2026-07-15T09:30:00Z'))).toBe(false)
  })

  it('late slot runs past midnight into the next day', () => {
    // Fri 16 Jan 2026 23:30 GMT → open; Sat 00:30 → still Friday's slot; Sat 01:00 → closed
    expect(isOpenAt(hours, [], new Date('2026-01-16T23:30:00Z'))).toBe(true)
    expect(isOpenAt(hours, [], new Date('2026-01-17T00:30:00Z'))).toBe(true)
    expect(isOpenAt(hours, [], new Date('2026-01-17T01:00:00Z'))).toBe(false)
    // Thu → Fri at 00:30 is closed (Thursday shuts at 23:00)
    expect(isOpenAt(hours, [], new Date('2026-01-16T00:30:00Z'))).toBe(false)
  })

  it('a closure shuts the whole local day, including its after-midnight spill', () => {
    expect(isOpenAt(hours, ['2026-01-14'], new Date('2026-01-14T12:00:00Z'))).toBe(false)
    expect(isOpenAt(hours, ['2026-01-16'], new Date('2026-01-17T00:30:00Z'))).toBe(false)
    expect(isOpenAt(hours, new Set(['2026-01-17']), new Date('2026-01-17T00:30:00Z'))).toBe(true) // spill belongs to Friday
  })

  it('opensAt === closesAt means open 24h', () => {
    expect(isOpenAt([{ dayOfWeek: 2, opensAt: '00:00', closesAt: '00:00' }], [], new Date('2026-01-14T03:00:00Z'))).toBe(true)
  })

  it('no hours = always closed', () => {
    expect(isOpenAt([], [], new Date('2026-01-14T12:00:00Z'))).toBe(false)
  })
})

describe('localMidnightUtc / localDateRange', () => {
  it('handles GMT and BST', () => {
    expect(localMidnightUtc('2026-01-14').toISOString()).toBe('2026-01-14T00:00:00.000Z')
    expect(localMidnightUtc('2026-07-15').toISOString()).toBe('2026-07-14T23:00:00.000Z')
  })
  it('handles the clock-change days', () => {
    // Clocks go forward 29 Mar 2026 (01:00 GMT), back 25 Oct 2026 (02:00 BST)
    expect(localMidnightUtc('2026-03-29').toISOString()).toBe('2026-03-29T00:00:00.000Z')
    expect(localMidnightUtc('2026-03-30').toISOString()).toBe('2026-03-29T23:00:00.000Z')
    expect(localMidnightUtc('2026-10-25').toISOString()).toBe('2026-10-24T23:00:00.000Z')
    expect(localMidnightUtc('2026-10-26').toISOString()).toBe('2026-10-26T00:00:00.000Z')
  })
  it('range is inclusive of the last day and defaults to today', () => {
    const r = localDateRange('2026-07-01', '2026-07-31')
    expect(r.start.toISOString()).toBe('2026-06-30T23:00:00.000Z')
    expect(r.end.toISOString()).toBe('2026-07-31T23:00:00.000Z')
    const today = localDateRange(undefined, undefined, new Date('2026-07-15T12:00:00Z'))
    expect([today.from, today.to]).toEqual(['2026-07-15', '2026-07-15'])
  })
})

describe('timeToMinutes', () => {
  it('parses HH:MM and HH:MM:SS', () => {
    expect(timeToMinutes('00:00')).toBe(0)
    expect(timeToMinutes('23:59:59')).toBe(23 * 60 + 59)
  })
  it('rejects invalid times', () => {
    expect(() => timeToMinutes('24:00')).toThrow()
    expect(() => timeToMinutes('nope')).toThrow()
  })
})
