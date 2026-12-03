'use client'

import { Banknote, CreditCard, MapPin, Phone, Printer, RotateCcw, ShoppingBag, StickyNote, Truck, User } from 'lucide-react'
import { useCallback, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { STATUS_LABEL, STATUS_TONE } from '@/lib/order-status'
import { formatTime, formatWhen } from '@/lib/format'
import type { OrderStatus } from '@/server/db/schema/orders'
import { api, inputToPence, penceToInput, useApi } from './api'
import { Badge, Button, Drawer, ErrorNotice, Field, Modal, MoneyInput, Skeleton, Textarea, cn, useConfirm, useRun } from './ui'

export type OrderDetailData = {
  orderNumber: string
  status: OrderStatus
  fulfilment: 'delivery' | 'collection'
  paymentMethod: 'card' | 'cash'
  paymentStatus: string
  branch: { slug: string; name: string; phone: string }
  branchId: number
  customerName: string
  customerEmail: string
  customerPhone: string
  isGuest: boolean
  delivery: { line1: string | null; line2: string | null; city: string | null; postcode: string | null; instructions: string | null } | null
  items: { productName: string; quantity: number; unitPricePence: number; lineTotalPence: number; notes: string | null; modifiers: { groupName: string; modifierName: string; priceDeltaPence: number }[] }[]
  subtotalPence: number
  deliveryFeePence: number
  discountPence: number
  totalPence: number
  notes: string | null
  scheduledFor: string | null
  estimatedReadyAt: string | null
  placedAt: string | null
  createdAt: string
  cancelReason: string | null
  history: { fromStatus: OrderStatus | null; toStatus: OrderStatus; note: string | null; createdAt: string }[]
  payments: { provider: string; status: string; amountPence: number; refundedPence: number; failureReason: string | null; createdAt: string }[]
  nextStatuses: OrderStatus[]
}

export const ACTION_LABEL: Record<string, (fulfilment: 'delivery' | 'collection') => string> = {
  accepted: () => 'Accept',
  preparing: () => 'Start cooking',
  ready: () => 'Mark ready',
  out_for_delivery: () => 'Out for delivery',
  completed: (f) => (f === 'delivery' ? 'Delivered' : 'Collected'),
}
export const NEGATIVE: OrderStatus[] = ['rejected', 'cancelled']

/** Move an order to a new status; asks for a reason first when rejecting/cancelling. */
export function useStatusAction() {
  const run = useRun()
  const confirm = useConfirm()
  return useCallback(
    async (orderNumber: string, to: OrderStatus): Promise<boolean> => {
      let note: string | undefined
      if (NEGATIVE.includes(to)) {
        const r = await confirm({
          title: `${to === 'rejected' ? 'Reject' : 'Cancel'} order ${orderNumber}?`,
          message: 'The customer is emailed with this reason. Paid card orders are refunded automatically.',
          confirmLabel: to === 'rejected' ? 'Reject order' : 'Cancel order',
          danger: true,
          input: { label: 'Reason (shown to the customer)', placeholder: 'e.g. Sorry, we’ve run out of chicken tonight', required: true, multiline: true },
        })
        if (!r) return false
        note = r.value
      }
      const res = await run(() => api<{ refund: { refundedPence: number } | { error: string } | null }>(`/api/admin/orders/${orderNumber}/status`, { method: 'PATCH', body: { to, note } }))
      return !!res
    },
    [run, confirm],
  )
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>
}

export function printTicket(o: OrderDetailData) {
  const w = window.open('', '_blank', 'width=380,height=640')
  if (!w) return
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const lines = o.items
    .map((i) => `<div class="l"><b>${i.quantity}×</b> ${esc(i.productName)}${i.modifiers.map((m) => `<div class="m">+ ${esc(m.modifierName)}</div>`).join('')}${i.notes ? `<div class="m">“${esc(i.notes)}”</div>` : ''}</div>`)
    .join('')
  const addr = o.delivery ? `<p><b>Deliver to</b><br>${[o.delivery.line1, o.delivery.line2, o.delivery.city, o.delivery.postcode].filter(Boolean).map((x) => esc(x!)).join('<br>')}${o.delivery.instructions ? `<br><i>${esc(o.delivery.instructions)}</i>` : ''}</p>` : ''
  w.document.write(`<!doctype html><title>${o.orderNumber}</title><style>
    body{font:14px/1.35 monospace;width:300px;margin:8px auto}h1{font-size:22px;margin:0}hr{border:0;border-top:1px dashed #000}
    .l{margin:6px 0;font-size:15px}.m{margin-left:22px;font-size:13px}.t{display:flex;justify-content:space-between}</style>
    <h1>${o.orderNumber}</h1><div>${o.fulfilment === 'delivery' ? 'DELIVERY' : 'COLLECTION'} · ${o.paymentMethod === 'cash' ? 'CASH — TAKE ' + formatPrice(o.totalPence) : 'PAID BY CARD'}</div>
    <div>${esc(o.branch.name)} · ${formatWhen(o.placedAt ?? o.createdAt)}</div>${o.scheduledFor ? `<div><b>FOR ${formatWhen(o.scheduledFor)}</b></div>` : ''}<hr>
    ${lines}<hr>${o.notes ? `<p><b>Note:</b> ${esc(o.notes)}</p>` : ''}${addr}
    <p>${esc(o.customerName)}<br>${esc(o.customerPhone)}</p><hr><div class="t"><b>TOTAL</b><b>${formatPrice(o.totalPence)}</b></div>
    <script>onload=()=>{print();setTimeout(close,300)}</script>`)
  w.document.close()
}

function Section({ icon: Icon, title, children }: { icon: typeof User; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" /> {title}
      </h3>
      {children}
    </section>
  )
}

export function OrderDrawer({ orderNumber, onClose, onChanged, canRefund }: { orderNumber: string | null; onClose: () => void; onChanged: () => void; canRefund: boolean }) {
  const { data, error, reload } = useApi<OrderDetailData>(orderNumber ? `/api/admin/orders/${orderNumber}` : null)
  const doStatus = useStatusAction()
  const [busy, setBusy] = useState<string | null>(null)
  const [refunding, setRefunding] = useState(false)
  const o = data && data.orderNumber === orderNumber ? data : null

  const move = async (to: OrderStatus) => {
    if (!o) return
    setBusy(to)
    const ok = await doStatus(o.orderNumber, to)
    setBusy(null)
    if (ok) {
      reload()
      onChanged()
    }
  }

  const card = o?.payments.find((p) => p.provider !== 'cash' && (p.status === 'succeeded' || p.refundedPence > 0))
  const refundable = card ? card.amountPence - card.refundedPence : 0

  return (
    <>
      <Drawer
        open={!!orderNumber}
        onClose={onClose}
        width="max-w-lg"
        title={
          <span className="flex items-center gap-3">
            {orderNumber}
            {o && <StatusBadge status={o.status} />}
          </span>
        }
        subtitle={o ? `${o.branch.name} · placed ${formatWhen(o.placedAt ?? o.createdAt)}` : undefined}
        footer={
          o && (
            <>
              <Button icon={Printer} onClick={() => printTicket(o)}>
                Print ticket
              </Button>
              {canRefund && o.paymentMethod === 'card' && refundable > 0 && (
                <Button icon={RotateCcw} onClick={() => setRefunding(true)}>
                  Refund…
                </Button>
              )}
              {o.nextStatuses
                .filter((s) => NEGATIVE.includes(s) && !(s === 'cancelled' && o.nextStatuses.includes('rejected')))
                .map((s) => (
                  <Button key={s} variant="danger" loading={busy === s} onClick={() => move(s)}>
                    {s === 'rejected' ? 'Reject' : 'Cancel order'}
                  </Button>
                ))}
              {o.nextStatuses
                .filter((s) => !NEGATIVE.includes(s))
                .map((s) => (
                  <Button key={s} variant="primary" loading={busy === s} onClick={() => move(s)}>
                    {ACTION_LABEL[s]?.(o.fulfilment) ?? STATUS_LABEL[s]}
                  </Button>
                ))}
            </>
          )
        }
      >
        {error && <ErrorNotice error={error} onRetry={reload} />}
        {!o && !error && (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-40" />
            <Skeleton className="h-24" />
          </div>
        )}
        {o && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              <Badge tone={o.fulfilment === 'delivery' ? 'violet' : 'blue'}>
                {o.fulfilment === 'delivery' ? <Truck className="size-3.5" /> : <ShoppingBag className="size-3.5" />}
                {o.fulfilment === 'delivery' ? 'Delivery' : 'Collection'}
              </Badge>
              <Badge tone={o.paymentMethod === 'cash' ? 'amber' : 'green'}>
                {o.paymentMethod === 'cash' ? <Banknote className="size-3.5" /> : <CreditCard className="size-3.5" />}
                {o.paymentMethod === 'cash' ? `Cash — ${o.paymentStatus === 'paid' ? 'collected' : 'to collect'}` : `Card — ${o.paymentStatus.replace('_', ' ')}`}
              </Badge>
              {o.scheduledFor && <Badge tone="gold">For {formatWhen(o.scheduledFor)}</Badge>}
            </div>

            {o.cancelReason && (
              <p className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
                <b>Reason:</b> {o.cancelReason}
              </p>
            )}

            <Section icon={User} title="Customer">
              <p className="font-semibold">
                {o.customerName} {o.isGuest && <span className="ml-1 text-xs font-normal text-muted-foreground">(guest)</span>}
              </p>
              <a href={`tel:${o.customerPhone}`} className="mt-1 inline-flex items-center gap-2 text-sm text-gold hover:underline">
                <Phone className="size-4" aria-hidden="true" /> {o.customerPhone}
              </a>
              <p className="text-sm text-muted-foreground">{o.customerEmail}</p>
            </Section>

            {o.delivery && (
              <Section icon={MapPin} title="Delivery address">
                <p className="text-sm leading-relaxed">{[o.delivery.line1, o.delivery.line2, o.delivery.city, o.delivery.postcode].filter(Boolean).join(', ')}</p>
                {o.delivery.instructions && <p className="mt-1 text-sm text-muted-foreground">“{o.delivery.instructions}”</p>}
              </Section>
            )}

            {o.notes && (
              <Section icon={StickyNote} title="Customer note">
                <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{o.notes}</p>
              </Section>
            )}

            <Section icon={ShoppingBag} title="Items">
              <ul className="divide-y divide-border/60 rounded-xl border border-border">
                {o.items.map((i, n) => (
                  <li key={n} className="flex gap-3 px-4 py-3">
                    <span className="font-display text-xl text-gold">{i.quantity}×</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{i.productName}</p>
                      {i.modifiers.map((m, k) => (
                        <p key={k} className="text-sm text-muted-foreground">
                          + {m.modifierName}
                          {m.priceDeltaPence > 0 && ` (${formatPrice(m.priceDeltaPence)})`}
                        </p>
                      ))}
                      {i.notes && <p className="text-sm text-amber-300">“{i.notes}”</p>}
                    </div>
                    <span className="tabular-nums">{formatPrice(i.lineTotalPence)}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1 text-sm">
                <Row k="Subtotal" v={formatPrice(o.subtotalPence)} />
                {o.fulfilment === 'delivery' && <Row k="Delivery" v={formatPrice(o.deliveryFeePence)} />}
                {o.discountPence > 0 && <Row k="Discount" v={`−${formatPrice(o.discountPence)}`} />}
                <Row k="Total" v={formatPrice(o.totalPence)} strong />
              </dl>
            </Section>

            {o.payments.length > 0 && (
              <Section icon={CreditCard} title="Payments">
                <ul className="space-y-2 text-sm">
                  {o.payments.map((p, n) => (
                    <li key={n} className="flex items-center justify-between rounded-xl bg-secondary/40 px-4 py-2.5">
                      <span className="capitalize">
                        {p.provider} · {p.status.replace('_', ' ')}
                        {p.failureReason && <span className="text-muted-foreground"> — {p.failureReason}</span>}
                      </span>
                      <span className="tabular-nums">
                        {formatPrice(p.amountPence)}
                        {p.refundedPence > 0 && <span className="ml-2 text-red-300">(−{formatPrice(p.refundedPence)} refunded)</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section icon={RotateCcw} title="History">
              <ol className="relative space-y-3 border-l border-border pl-5">
                {o.history.map((h, n) => (
                  <li key={n} className="relative">
                    <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-gold" />
                    <p className="text-sm font-semibold">
                      {STATUS_LABEL[h.toStatus]} <span className="font-normal text-muted-foreground">· {formatTime(h.createdAt)}</span>
                    </p>
                    {h.note && <p className="text-sm text-muted-foreground">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </Section>
          </div>
        )}
      </Drawer>
      {o && <RefundModal open={refunding} onClose={() => setRefunding(false)} order={o} max={refundable} onDone={() => { reload(); onChanged() }} />}
    </>
  )
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between', strong && 'border-t border-border pt-2 text-base font-bold')}>
      <dt className={strong ? '' : 'text-muted-foreground'}>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  )
}

function RefundModal({ open, onClose, order, max, onDone }: { open: boolean; onClose: () => void; order: OrderDetailData; max: number; onDone: () => void }) {
  const run = useRun()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const pence = amount.trim() ? inputToPence(amount) : max
  const bad = pence === null || pence <= 0 || pence > max || reason.trim().length < 3

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Refund ${order.orderNumber}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={bad}
            onClick={async () => {
              setBusy(true)
              const r = await run(() => api(`/api/admin/orders/${order.orderNumber}/refund`, { method: 'POST', body: { amountPence: pence, reason: reason.trim() } }), 'Refund sent to Stripe')
              setBusy(false)
              if (r) {
                setAmount('')
                setReason('')
                onClose()
                onDone()
              }
            }}
          >
            Refund {pence !== null && pence > 0 ? formatPrice(pence) : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Up to {formatPrice(max)} can still be refunded to the customer’s card. Leave the amount empty for the full amount.</p>
        <Field label="Amount" error={pence !== null && pence > max ? `Max ${formatPrice(max)}` : null}>
          <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={penceToInput(max)} />
        </Field>
        <Field label="Reason">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Missing item" />
        </Field>
      </div>
    </Modal>
  )
}
