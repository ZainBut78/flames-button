import type { Role } from '@/server/db/schema/auth'
import type { Fulfilment, OrderStatus } from '@/server/db/schema/orders'

/**
 * Order state machine (design doc §7). The single source of truth for which
 * status changes are allowed, by whom, and for which fulfilment type.
 */
export type Actor = Role | 'system'

type Transition = {
  from: OrderStatus
  to: OrderStatus
  /** Lowest role allowed (staff < manager < admin), or 'system' only. */
  by: 'system' | 'staff' | 'manager'
  only?: Fulfilment
}

export const TRANSITIONS: readonly Transition[] = [
  { from: 'pending_payment', to: 'placed', by: 'system' },
  { from: 'pending_payment', to: 'expired', by: 'system' },
  { from: 'expired', to: 'placed', by: 'system' }, // payment arrived late — honour it

  { from: 'placed', to: 'accepted', by: 'staff' },
  { from: 'placed', to: 'rejected', by: 'staff' },
  { from: 'accepted', to: 'preparing', by: 'staff' },
  { from: 'preparing', to: 'ready', by: 'staff' },
  { from: 'ready', to: 'completed', by: 'staff', only: 'collection' },
  { from: 'ready', to: 'out_for_delivery', by: 'staff', only: 'delivery' },
  { from: 'out_for_delivery', to: 'completed', by: 'staff' },

  { from: 'placed', to: 'cancelled', by: 'manager' },
  { from: 'accepted', to: 'cancelled', by: 'manager' },
  { from: 'preparing', to: 'cancelled', by: 'manager' },
  { from: 'ready', to: 'cancelled', by: 'manager' },
]

export const ACTIVE_STATUSES: readonly OrderStatus[] = ['placed', 'accepted', 'preparing', 'ready', 'out_for_delivery']
export const TERMINAL_STATUSES: readonly OrderStatus[] = ['completed', 'cancelled', 'rejected', 'expired']

/** Which timestamp column each status sets. */
export const STATUS_TIMESTAMP = {
  placed: 'placedAt',
  accepted: 'acceptedAt',
  ready: 'readyAt',
  out_for_delivery: 'outForDeliveryAt',
  completed: 'completedAt',
  cancelled: 'cancelledAt',
  rejected: 'cancelledAt',
} as const satisfies Partial<Record<OrderStatus, string>>

const RANK = { staff: 1, manager: 2, admin: 3 } as const

function actorSatisfies(actor: Actor, by: Transition['by']): boolean {
  if (by === 'system') return actor === 'system'
  if (actor === 'system' || actor === 'customer') return false
  return RANK[actor] >= RANK[by]
}

export type TransitionCheck = { ok: true } | { ok: false; reason: 'not_allowed' | 'forbidden' | 'wrong_fulfilment' }

export function checkTransition(from: OrderStatus, to: OrderStatus, actor: Actor, fulfilment: Fulfilment): TransitionCheck {
  const t = TRANSITIONS.find((x) => x.from === from && x.to === to)
  if (!t) return { ok: false, reason: 'not_allowed' }
  if (t.only && t.only !== fulfilment) return { ok: false, reason: 'wrong_fulfilment' }
  if (!actorSatisfies(actor, t.by)) return { ok: false, reason: 'forbidden' }
  return { ok: true }
}

/** Next statuses an actor may move an order to — handy for the admin UI buttons. */
export function nextStatuses(from: OrderStatus, actor: Actor, fulfilment: Fulfilment): OrderStatus[] {
  return TRANSITIONS.filter((t) => t.from === from && checkTransition(from, t.to, actor, fulfilment).ok).map((t) => t.to)
}
