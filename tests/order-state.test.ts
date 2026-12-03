import { describe, expect, it } from 'vitest'
import { ORDER_STATUSES } from '@/server/db/schema/orders'
import { checkTransition, nextStatuses, TRANSITIONS } from '@/server/services/order-state'

describe('order state machine', () => {
  it('happy path for collection', () => {
    expect(checkTransition('placed', 'accepted', 'staff', 'collection').ok).toBe(true)
    expect(checkTransition('accepted', 'preparing', 'staff', 'collection').ok).toBe(true)
    expect(checkTransition('preparing', 'ready', 'staff', 'collection').ok).toBe(true)
    expect(checkTransition('ready', 'completed', 'staff', 'collection').ok).toBe(true)
  })

  it('delivery must go out for delivery before completing', () => {
    expect(checkTransition('ready', 'completed', 'staff', 'delivery')).toEqual({ ok: false, reason: 'wrong_fulfilment' })
    expect(checkTransition('ready', 'out_for_delivery', 'staff', 'delivery').ok).toBe(true)
    expect(checkTransition('out_for_delivery', 'completed', 'staff', 'delivery').ok).toBe(true)
    expect(checkTransition('ready', 'out_for_delivery', 'staff', 'collection')).toEqual({ ok: false, reason: 'wrong_fulfilment' })
  })

  it('only the system confirms payment or expires orders', () => {
    for (const actor of ['customer', 'staff', 'manager', 'admin'] as const) {
      expect(checkTransition('pending_payment', 'placed', actor, 'collection')).toEqual({ ok: false, reason: 'forbidden' })
      expect(checkTransition('pending_payment', 'expired', actor, 'collection')).toEqual({ ok: false, reason: 'forbidden' })
    }
    expect(checkTransition('pending_payment', 'placed', 'system', 'collection').ok).toBe(true)
    expect(checkTransition('expired', 'placed', 'system', 'delivery').ok).toBe(true)
  })

  it('staff can reject a new order but only managers+ can cancel', () => {
    expect(checkTransition('placed', 'rejected', 'staff', 'delivery').ok).toBe(true)
    expect(checkTransition('placed', 'cancelled', 'staff', 'delivery')).toEqual({ ok: false, reason: 'forbidden' })
    expect(checkTransition('preparing', 'cancelled', 'manager', 'delivery').ok).toBe(true)
    expect(checkTransition('ready', 'cancelled', 'admin', 'delivery').ok).toBe(true)
  })

  it('customers can never change status', () => {
    for (const t of TRANSITIONS) expect(checkTransition(t.from, t.to, 'customer', t.only ?? 'delivery').ok).toBe(false)
  })

  it('terminal states have no way out (except a late payment on an expired order)', () => {
    for (const from of ['completed', 'cancelled', 'rejected'] as const) {
      for (const to of ORDER_STATUSES) {
        for (const actor of ['system', 'admin'] as const) expect(checkTransition(from, to, actor, 'delivery').ok).toBe(false)
      }
    }
  })

  it('cannot skip steps', () => {
    expect(checkTransition('placed', 'ready', 'admin', 'collection')).toEqual({ ok: false, reason: 'not_allowed' })
    expect(checkTransition('accepted', 'completed', 'admin', 'collection')).toEqual({ ok: false, reason: 'not_allowed' })
  })

  it('nextStatuses lists the buttons a user can press', () => {
    expect(nextStatuses('placed', 'staff', 'delivery').sort()).toEqual(['accepted', 'rejected'])
    expect(nextStatuses('placed', 'manager', 'delivery').sort()).toEqual(['accepted', 'cancelled', 'rejected'])
    expect(nextStatuses('ready', 'staff', 'collection')).toEqual(['completed'])
    expect(nextStatuses('completed', 'admin', 'collection')).toEqual([])
  })
})
