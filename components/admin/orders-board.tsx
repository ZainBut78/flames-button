'use client'

import { AnimatePresence, motion } from 'motion/react'
import { Banknote, Bell, BellOff, ChefHat, Clock, CreditCard, ShoppingBag, StickyNote, Truck } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { elapsed, formatTime, minutesSince } from '@/lib/format'
import type { OrderStatus } from '@/server/db/schema/orders'
import { nextStatuses } from '@/server/services/order-state'
import { useAdmin } from './admin-shell'
import { useApi } from './api'
import { ACTION_LABEL, NEGATIVE, OrderDrawer, StatusBadge, useStatusAction } from './order-detail'
import { Badge, Button, EmptyState, ErrorNotice, PageHeader, Skeleton, cn } from './ui'

type BoardOrder = {
  orderNumber: string
  status: OrderStatus
  fulfilment: 'delivery' | 'collection'
  paymentMethod: 'card' | 'cash'
  paymentStatus: string
  customerName: string
  customerPhone: string
  customerNotes: string | null
  deliveryPostcode: string | null
  totalPence: number
  scheduledFor: string | null
  placedAt: string | null
  createdAt: string
  items: { name: string; quantity: number; notes: string | null; options: string[] }[]
}

const COLUMNS: { id: string; title: string; statuses: OrderStatus[]; tone: string }[] = [
  { id: 'new', title: 'New', statuses: ['placed'], tone: 'text-red-300' },
  { id: 'kitchen', title: 'In the kitchen', statuses: ['accepted', 'preparing'], tone: 'text-orange-300' },
  { id: 'ready', title: 'Ready / on the way', statuses: ['ready', 'out_for_delivery'], tone: 'text-emerald-300' },
]

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    ;[880, 1175, 880].forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      o.type = 'sine'
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22)
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + i * 0.22 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + i * 0.22)
      o.stop(ctx.currentTime + i * 0.22 + 0.22)
    })
    window.setTimeout(() => ctx.close(), 1200)
  } catch {}
}

export function OrdersBoard() {
  const { me, can, branchId, branch } = useAdmin()
  const doStatus = useStatusAction()
  const { data, error, reload, loading } = useApi<{ orders: BoardOrder[] }>(branchId ? `/api/admin/orders?branchId=${branchId}&expand=items&limit=100` : null, { refreshMs: 8000 })
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [sound, setSound] = useState(false)
  const [now, setNow] = useState(0)
  const seen = useRef<Set<string> | null>(null)

  useEffect(() => {
    try {
      setSound(localStorage.getItem('fb-admin-sound') === '1')
    } catch {}
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 20000)
    return () => window.clearInterval(t)
  }, [])

  // Ring when an order we haven't seen before lands in "New".
  useEffect(() => {
    if (!data) return
    const fresh = new Set(data.orders.filter((o) => o.status === 'placed').map((o) => o.orderNumber))
    if (seen.current && sound && [...fresh].some((n) => !seen.current!.has(n))) beep()
    seen.current = fresh
  }, [data, sound])

  const toggleSound = () => {
    const v = !sound
    setSound(v)
    try {
      localStorage.setItem('fb-admin-sound', v ? '1' : '0')
    } catch {}
    if (v) beep()
  }

  const move = useCallback(
    async (o: BoardOrder, to: OrderStatus) => {
      setBusy(`${o.orderNumber}:${to}`)
      const ok = await doStatus(o.orderNumber, to)
      setBusy(null)
      if (ok) reload()
    },
    [doStatus, reload],
  )

  const orders = data?.orders ?? []

  return (
    <>
      <PageHeader
        title="Live orders"
        subtitle={branch ? `${branch.name} · updates every few seconds${branch.acceptingOrders ? '' : ' · online ordering is PAUSED'}` : undefined}
        actions={
          <Button icon={sound ? Bell : BellOff} variant={sound ? 'primary' : 'secondary'} onClick={toggleSound} aria-pressed={sound}>
            {sound ? 'Sound on' : 'Sound off'}
          </Button>
        }
      />

      {error && error.status !== 401 && <div className="mb-4"><ErrorNotice error={error} onRetry={reload} /></div>}
      {!branchId && <EmptyState icon={ChefHat} title="No branch assigned" text="Ask an admin to give you access to a branch." />}

      {branchId && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] items-start gap-5">
          {COLUMNS.map((col) => {
            const list = orders.filter((o) => col.statuses.includes(o.status)).sort((a, b) => +new Date(a.placedAt ?? a.createdAt) - +new Date(b.placedAt ?? b.createdAt))
            return (
              <section key={col.id} aria-label={col.title} className="rounded-2xl border border-border bg-card/40 p-3">
                <header className="mb-3 flex items-center justify-between px-2 pt-1">
                  <h2 className={cn('font-display text-2xl tracking-wide uppercase', col.tone)}>{col.title}</h2>
                  <span className="grid h-7 min-w-7 place-items-center rounded-full bg-secondary px-2 text-sm font-bold tabular-nums">{list.length}</span>
                </header>
                <div className="space-y-3">
                  {loading && !data && <Skeleton className="h-48" />}
                  <AnimatePresence initial={false}>
                    {list.map((o) => {
                      const placed = new Date(o.placedAt ?? o.createdAt)
                      const mins = now ? minutesSince(placed, now) : 0
                      const late = o.status !== 'ready' && o.status !== 'out_for_delivery' && mins >= 20
                      const next = nextStatuses(o.status, me.user.role, o.fulfilment).filter((s) => !NEGATIVE.includes(s))
                      const neg = nextStatuses(o.status, me.user.role, o.fulfilment).filter((s) => NEGATIVE.includes(s))
                      return (
                        <motion.article
                          key={o.orderNumber}
                          layout
                          initial={{ opacity: 0, y: 12, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className={cn('rounded-2xl border bg-card p-4 shadow-sm', o.status === 'placed' ? 'border-primary/60 shadow-primary/10' : 'border-border')}
                        >
                          <button type="button" onClick={() => setOpen(o.orderNumber)} className="block w-full text-left">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-display text-2xl leading-none tracking-wide whitespace-nowrap">{o.orderNumber}</p>
                                <p className="mt-1 text-sm font-medium">{o.customerName}</p>
                              </div>
                              <div className="text-right">
                                <p className={cn('flex items-center justify-end gap-1 text-sm font-semibold whitespace-nowrap tabular-nums', late ? 'text-red-300' : 'text-muted-foreground')}>
                                  <Clock className="size-3.5" aria-hidden="true" />
                                  {now ? elapsed(placed, now) : formatTime(placed)}
                                </p>
                                <p className="text-xs text-muted-foreground">{formatTime(placed)}</p>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-1.5">
                              <Badge tone={o.fulfilment === 'delivery' ? 'violet' : 'blue'}>
                                {o.fulfilment === 'delivery' ? <Truck className="size-3.5" /> : <ShoppingBag className="size-3.5" />}
                                {o.fulfilment === 'delivery' ? `Delivery${o.deliveryPostcode ? ` · ${o.deliveryPostcode}` : ''}` : 'Collection'}
                              </Badge>
                              <Badge tone={o.paymentMethod === 'cash' ? 'amber' : 'green'}>
                                {o.paymentMethod === 'cash' ? <Banknote className="size-3.5" /> : <CreditCard className="size-3.5" />}
                                {o.paymentMethod === 'cash' ? `Cash ${formatPrice(o.totalPence)}` : 'Paid'}
                              </Badge>
                              {o.scheduledFor && <Badge tone="gold">For {formatTime(o.scheduledFor)}</Badge>}
                              {o.status !== 'placed' && <StatusBadge status={o.status} />}
                            </div>

                            <ul className="mt-3 space-y-1.5 border-t border-border/60 pt-3">
                              {o.items.map((i, n) => (
                                <li key={n} className="flex gap-2 text-sm">
                                  <span className="font-bold text-gold tabular-nums">{i.quantity}×</span>
                                  <span className="min-w-0">
                                    <span className="font-medium">{i.name}</span>
                                    {i.options.length > 0 && <span className="block text-muted-foreground">{i.options.join(' · ')}</span>}
                                    {i.notes && <span className="block text-amber-300">“{i.notes}”</span>}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            {o.customerNotes && (
                              <p className="mt-3 flex gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                                <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                {o.customerNotes}
                              </p>
                            )}
                          </button>

                          {can('orders:update_status') && (next.length > 0 || neg.length > 0) && (
                            <div className="mt-4 flex gap-2">
                              {neg.slice(0, 1).map((s) => (
                                <Button key={s} variant="danger" size="sm" className="h-10" loading={busy === `${o.orderNumber}:${s}`} onClick={() => move(o, s)}>
                                  {s === 'rejected' ? 'Reject' : 'Cancel'}
                                </Button>
                              ))}
                              {next.map((s) => (
                                <Button key={s} variant={s === 'completed' ? 'success' : 'primary'} className="h-10 flex-1" loading={busy === `${o.orderNumber}:${s}`} onClick={() => move(o, s)}>
                                  {ACTION_LABEL[s]?.(o.fulfilment) ?? s}
                                </Button>
                              ))}
                            </div>
                          )}
                        </motion.article>
                      )
                    })}
                  </AnimatePresence>
                  {data && list.length === 0 && <p className="px-2 py-10 text-center text-sm text-muted-foreground">Nothing here</p>}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <OrderDrawer orderNumber={open} onClose={() => setOpen(null)} onChanged={reload} canRefund={can('orders:refund')} />
    </>
  )
}
