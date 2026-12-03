'use client'

import { motion } from 'motion/react'
import { AlertCircle, Check, ChefHat, Clock, CookingPot, Loader2, MapPin, PackageCheck, Phone, ReceiptText, RotateCcw, Store, Truck } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { formatDay, formatTime } from '@/lib/format'
import { formatUkPhone } from '@/lib/hours'
import { formatPrice } from '@/lib/menu'
import { customerSteps, isTerminal } from '@/lib/order-status'
import type { OrderStatus } from '@/server/db/schema/orders'
import { useReorder } from './reorder'
import { StripePay } from './stripe-pay'

type TrackedOrder = {
  orderNumber: string
  status: OrderStatus
  fulfilment: 'delivery' | 'collection'
  paymentMethod: 'card' | 'cash'
  paymentStatus: string
  branch: { slug: string; name: string; phone: string }
  customerName: string
  delivery: { line1: string | null; line2: string | null; city: string | null; postcode: string | null; instructions: string | null } | null
  items: { productId: number | null; productName: string; quantity: number; lineTotalPence: number; notes: string | null; modifiers: { modifierId: number | null; groupName: string; modifierName: string; priceDeltaPence: number }[] }[]
  subtotalPence: number
  deliveryFeePence: number
  totalPence: number
  notes: string | null
  scheduledFor: string | null
  estimatedReadyAt: string | null
  cancelReason: string | null
}

const STEP_ICON: Partial<Record<OrderStatus, typeof Check>> = { placed: ReceiptText, accepted: ChefHat, preparing: CookingPot, ready: PackageCheck, out_for_delivery: Truck, completed: Check }

export function TrackClient() {
  const { token } = useParams<{ token: string }>()
  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [missing, setMissing] = useState(false)
  const [pay, setPay] = useState<{ clientSecret: string; publishableKey: string } | null>(null)
  const [payError, setPayError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const status = useRef<OrderStatus | null>(null)
  const reorder = useReorder()
  const [reorderMsg, setReorderMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/orders/track/${token}`, { cache: 'no-store' })
      if (r.status === 404) return setMissing(true)
      if (!r.ok) return
      const o: TrackedOrder = await r.json()
      status.current = o.status
      setOrder(o)
      if (o.status !== 'pending_payment') setConfirming(false)
    } catch {}
  }, [token])

  useEffect(() => {
    load()
    const t = window.setInterval(() => {
      if (!status.current || !isTerminal(status.current)) load()
    }, 8000)
    return () => window.clearInterval(t)
  }, [load])

  // Card order waiting for payment → get a (fresh) payment form.
  const needsPayment = order?.status === 'pending_payment' && order.paymentMethod === 'card'
  useEffect(() => {
    if (!needsPayment || pay || confirming) return
    fetch(`/api/orders/track/${token}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' } })
      .then((r) => r.json())
      .then((b) => {
        if (b.clientSecret && b.publishableKey) setPay({ clientSecret: b.clientSecret, publishableKey: b.publishableKey })
        else if (b.error) setPayError(b.error.message)
        else setPayError('Card payments are not available right now. Please call us to pay.')
      })
      .catch(() => setPayError('Could not load the payment form. Please refresh the page.'))
  }, [needsPayment, pay, confirming, token])

  if (missing) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-40 pb-24 text-center">
        <AlertCircle className="mx-auto size-14 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-4 font-display text-5xl uppercase">Order not found</h1>
        <p className="mt-2 text-muted-foreground">This link doesn&apos;t match an order. Check the link in your confirmation email.</p>
        <Link href="/" className="mt-8 inline-block rounded-full bg-primary px-8 py-4 font-semibold uppercase tracking-wide text-primary-foreground">
          Back to the menu
        </Link>
      </div>
    )
  }
  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-36 pb-24" aria-busy="true">
        <div className="skeleton h-12 w-2/3 rounded-xl" />
        <div className="skeleton mt-4 h-40 w-full rounded-3xl" />
        <div className="skeleton mt-4 h-64 w-full rounded-3xl" />
      </div>
    )
  }

  const steps = customerSteps(order.fulfilment)
  const current = steps.findIndex((s) => s.status === order.status)
  const failed = order.status === 'cancelled' || order.status === 'rejected' || order.status === 'expired'
  const delivery = order.fulfilment === 'delivery'
  const eta = order.estimatedReadyAt ? new Date(order.estimatedReadyAt) : null

  const headline =
    order.status === 'pending_payment' ? 'Almost done — payment needed' : failed ? (order.status === 'expired' ? 'Order expired' : 'Order cancelled') : order.status === 'completed' ? (delivery ? 'Delivered — enjoy!' : 'Collected — enjoy!') : (steps[current]?.label ?? 'Order received')

  return (
    <div className="mx-auto max-w-3xl px-4 pt-28 pb-24 md:pt-32">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">Order {order.orderNumber}</p>
      <h1 className="mt-2 font-display text-5xl uppercase leading-[0.95] md:text-6xl">{headline}</h1>
      {!failed && order.status !== 'completed' && order.status !== 'pending_payment' && (
        <p className="mt-3 flex items-center gap-2 text-lg text-muted-foreground">
          <Clock className="size-5 text-gold" aria-hidden="true" />
          {order.scheduledFor ? `Scheduled for ${formatDay(order.scheduledFor)} at ${formatTime(order.scheduledFor)}` : eta ? `Estimated ${delivery ? 'delivery' : 'ready'} around ${formatTime(new Date(eta.getTime() + (delivery ? 25 * 60_000 : 0)))}` : 'We’ll have it ready soon'}
        </p>
      )}

      {/* Payment */}
      {needsPayment && (
        <section className="mt-6 rounded-3xl border border-gold/40 bg-card p-5 md:p-6">
          <h2 className="font-display text-2xl uppercase">Pay {formatPrice(order.totalPence)} by card</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">Your order is saved. It goes to the kitchen as soon as payment goes through.</p>
          {confirming ? (
            <p className="flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Confirming your payment…
            </p>
          ) : pay ? (
            <StripePay
              clientSecret={pay.clientSecret}
              publishableKey={pay.publishableKey}
              returnUrl={`${typeof window !== 'undefined' ? window.location.origin : ''}/track/${token}`}
              label={`Pay ${formatPrice(order.totalPence)}`}
              onPaid={() => {
                setConfirming(true)
                load()
              }}
            />
          ) : payError ? (
            <p role="alert" className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
              {payError}
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading secure payment form…
            </p>
          )}
        </section>
      )}

      {failed && (
        <p className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm">
          {order.status === 'expired' ? 'This order wasn’t paid in time, so it was cancelled. No money was taken.' : `Sorry — this order was cancelled${order.cancelReason ? `: ${order.cancelReason}` : ''}.`}
          {order.paymentMethod === 'card' && order.status !== 'expired' ? ' If you paid by card, a full refund is on its way (5–10 working days).' : ''}
        </p>
      )}

      {/* Progress */}
      {!failed && order.status !== 'pending_payment' && (
        <ol className="mt-8 space-y-0" aria-label="Order progress">
          {steps.map((s, i) => {
            const done = i < current || order.status === 'completed'
            const active = i === current && order.status !== 'completed'
            const Icon = STEP_ICON[s.status] ?? Check
            return (
              <li key={s.status} className="relative flex gap-4 pb-6 last:pb-0">
                {i < steps.length - 1 && <span aria-hidden="true" className={`absolute top-11 left-[1.375rem] h-[calc(100%-2.75rem)] w-0.5 ${done ? 'bg-gold' : 'bg-border'}`} />}
                <motion.span
                  initial={false}
                  animate={active ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                  transition={active ? { repeat: Infinity, duration: 1.8 } : undefined}
                  className={`relative grid size-11 shrink-0 place-items-center rounded-full border-2 ${done ? 'border-gold bg-gold text-background' : active ? 'border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/40' : 'border-border bg-card text-muted-foreground'}`}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </motion.span>
                <div className="pt-1.5">
                  <p className={`font-semibold ${active ? 'text-foreground' : done ? 'text-foreground/90' : 'text-muted-foreground'}`}>{s.label}</p>
                  {(active || (done && i === current - 1)) && <p className="text-sm text-muted-foreground">{s.hint}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {/* Details */}
      <section className="mt-8 rounded-3xl border border-border bg-card p-5 md:p-6">
        <h2 className="font-display text-2xl uppercase">Your order</h2>
        <ul className="mt-4 space-y-3">
          {order.items.map((i, k) => (
            <li key={k} className="flex justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {i.quantity} × {i.productName}
                </p>
                {i.modifiers.length > 0 && <p className="text-sm text-muted-foreground">{i.modifiers.map((m) => m.modifierName).join(' · ')}</p>}
                {i.notes && <p className="text-sm text-muted-foreground">“{i.notes}”</p>}
              </div>
              <span className="tabular-nums text-gold">{formatPrice(i.lineTotalPence)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-border pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{formatPrice(order.subtotalPence)}</dd>
          </div>
          {delivery && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd className="tabular-nums">{order.deliveryFeePence ? formatPrice(order.deliveryFeePence) : 'Free'}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-3 text-base">
            <dt className="font-semibold">Total</dt>
            <dd className="font-display text-2xl tabular-nums">{formatPrice(order.totalPence)}</dd>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <dt>Payment</dt>
            <dd>{order.paymentMethod === 'card' ? (order.paymentStatus === 'paid' ? 'Paid by card' : 'Card') : `Cash ${delivery ? 'on delivery' : 'on collection'}`}</dd>
          </div>
        </dl>

        <div className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
          <div className="flex gap-3">
            {delivery ? <MapPin className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden="true" /> : <Store className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden="true" />}
            <div className="text-sm">
              <p className="font-semibold">{delivery ? 'Delivering to' : 'Collect from'}</p>
              {order.delivery ? (
                <address className="not-italic text-muted-foreground">
                  {order.delivery.line1}
                  {order.delivery.line2 ? `, ${order.delivery.line2}` : ''}
                  <br />
                  {order.delivery.city}, {order.delivery.postcode}
                  {order.delivery.instructions && (
                    <>
                      <br />“{order.delivery.instructions}”
                    </>
                  )}
                </address>
              ) : (
                <p className="text-muted-foreground">{order.branch.name}</p>
              )}
            </div>
          </div>
          <div className="flex gap-3">
            <Phone className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-semibold">Need help?</p>
              <a href={`tel:${order.branch.phone}`} className="text-primary hover:underline">
                Call {formatUkPhone(order.branch.phone)}
              </a>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            const r = reorder(order.items)
            setReorderMsg(r.skipped ? `${r.added} added to your basket. ${r.skipped} item${r.skipped > 1 ? 's are' : ' is'} no longer available.` : null)
          }}
          className="flex items-center gap-2 rounded-full border border-border px-6 py-3 font-semibold transition-colors hover:border-gold"
        >
          <RotateCcw className="size-4 text-gold" aria-hidden="true" />
          Order again
        </button>
        <Link href="/" className="rounded-full px-6 py-3 font-semibold text-muted-foreground hover:text-foreground">
          Back to the menu
        </Link>
      </div>
      {reorderMsg && <p className="mt-3 text-sm text-muted-foreground">{reorderMsg}</p>}
      <p className="mt-8 text-xs text-muted-foreground">Bookmark this page to keep an eye on your order. We&apos;ve also emailed you the link.</p>
    </div>
  )
}
