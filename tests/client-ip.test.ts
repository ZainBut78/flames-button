import { describe, expect, it } from 'vitest'
import { clientIp } from '@/server/lib/rate-limit'

const h = (o: Record<string, string>) => new Headers(o)

describe('clientIp', () => {
  it('prefers X-Real-IP (our own Nginx)', () => {
    expect(clientIp(h({ 'x-real-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4')
  })
  it('falls back to the LAST X-Forwarded-For entry (hosting proxy)', () => {
    expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6, 5.5.5.5' }))).toBe('5.5.5.5')
  })
  it('a forged first X-Forwarded-For entry cannot change the identity', () => {
    const a = clientIp(h({ 'x-forwarded-for': 'fake-1, 5.5.5.5' }))
    const b = clientIp(h({ 'x-forwarded-for': 'fake-2, 5.5.5.5' }))
    expect(a).toBe(b)
  })
  it('unknown when no header', () => {
    expect(clientIp(h({}))).toBe('unknown')
  })
})
