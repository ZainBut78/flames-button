import type { Fulfilment, OrderStatus } from '@/server/db/schema/orders'

/** Words for the shop (admin) side. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Awaiting payment',
  placed: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  expired: 'Expired',
}

/** Tailwind tone classes per status (badge background + text). */
export const STATUS_TONE: Record<OrderStatus, string> = {
  pending_payment: 'bg-amber-500/15 text-amber-300',
  placed: 'bg-primary/20 text-red-300',
  accepted: 'bg-sky-500/15 text-sky-300',
  preparing: 'bg-orange-500/15 text-orange-300',
  ready: 'bg-emerald-500/15 text-emerald-300',
  out_for_delivery: 'bg-violet-500/15 text-violet-300',
  completed: 'bg-zinc-500/20 text-zinc-300',
  cancelled: 'bg-zinc-600/20 text-zinc-400',
  rejected: 'bg-zinc-600/20 text-zinc-400',
  expired: 'bg-zinc-600/20 text-zinc-400',
}

export const TERMINAL: readonly OrderStatus[] = ['completed', 'cancelled', 'rejected', 'expired']
export const isTerminal = (s: OrderStatus) => TERMINAL.includes(s)

/** The steps a customer sees on the tracking page. */
export function customerSteps(fulfilment: Fulfilment): { status: OrderStatus; label: string; hint: string }[] {
  const steps: { status: OrderStatus; label: string; hint: string }[] = [
    { status: 'placed', label: 'Order received', hint: "We've got your order." },
    { status: 'accepted', label: 'Accepted', hint: 'The kitchen has it.' },
    { status: 'preparing', label: 'Being cooked', hint: 'Cooked fresh, just for you.' },
    { status: 'ready', label: fulfilment === 'delivery' ? 'Ready to go' : 'Ready to collect', hint: fulfilment === 'delivery' ? 'Packed and waiting for the driver.' : 'Come on in — it’s hot.' },
  ]
  if (fulfilment === 'delivery') steps.push({ status: 'out_for_delivery', label: 'On the way', hint: 'Your driver is heading to you.' })
  steps.push({ status: 'completed', label: fulfilment === 'delivery' ? 'Delivered' : 'Collected', hint: 'Enjoy!' })
  return steps
}
