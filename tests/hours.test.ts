import { describe, expect, it } from 'vitest'
import { formatTime, formatUkPhone, latestClose, summariseHours, toWaNumber, usualClose } from '@/lib/hours'

const burton = [
  ...[0, 1, 2, 3, 6].map((d) => ({ dayOfWeek: d, opensAt: '16:15:00', closesAt: '03:00:00' })),
  ...[4, 5].map((d) => ({ dayOfWeek: d, opensAt: '16:15:00', closesAt: '04:00:00' })),
]

describe('hours formatting', () => {
  it('formats times', () => {
    expect(formatTime('16:15:00')).toBe('4:15pm')
    expect(formatTime('03:00')).toBe('3am')
    expect(formatTime('00:00')).toBe('midnight')
    expect(formatTime('12:00')).toBe('noon')
    expect(formatTime('12:30')).toBe('12:30pm')
  })

  it('groups days with the same hours', () => {
    expect(summariseHours(burton)).toEqual([
      { days: 'Mon–Thu, Sun', hours: '4:15pm – 3am' },
      { days: 'Fri, Sat', hours: '4:15pm – 4am' },
    ])
  })

  it('every day / closed days', () => {
    const daily = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, opensAt: '11:00', closesAt: '23:00' }))
    expect(summariseHours(daily)).toEqual([{ days: 'Every day', hours: '11am – 11pm' }])
    expect(summariseHours(daily.filter((s) => s.dayOfWeek !== 0))).toEqual([
      { days: 'Mon', hours: 'Closed' },
      { days: 'Tue–Sun', hours: '11am – 11pm' },
    ])
  })

  it('latest and usual closing time treat after-midnight as late', () => {
    expect(latestClose(burton)).toBe('4am')
    expect(usualClose(burton)).toBe('3am')
    expect(latestClose([{ dayOfWeek: 0, opensAt: '11:00', closesAt: '23:00' }, { dayOfWeek: 1, opensAt: '11:00', closesAt: '01:00' }])).toBe('1am')
  })

  it('builds wa.me numbers', () => {
    expect(toWaNumber('01283 543000')).toBe('441283543000')
    expect(toWaNumber('07700 900376')).toBe('447700900376')
    expect(toWaNumber('+44 7828 280376')).toBe('447828280376')
    expect(toWaNumber('0044 1283 543000')).toBe('441283543000')
    expect(toWaNumber('447828280376')).toBe('447828280376')
  })

  it('formats UK phone numbers', () => {
    expect(formatUkPhone('01283543000')).toBe('01283 543000')
    expect(formatUkPhone('07700900123')).toBe('07700 900123')
    expect(formatUkPhone('02079460000')).toBe('020 79460000')
  })
})
