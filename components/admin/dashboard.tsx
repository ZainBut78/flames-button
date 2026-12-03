'use client'

import { Banknote, CreditCard, Download, PoundSterling, Receipt, RotateCcw, ShoppingBag, TrendingUp, Truck } from 'lucide-react'
import { useId, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { formatDay } from '@/lib/format'
import { useAdmin } from './admin-shell'
import { qs, useApi } from './api'
import { RangePicker, useRange } from './date-range'
import { Button, Card, CardHeader, EmptyState, ErrorNotice, PageHeader, Skeleton, cn } from './ui'

type Summary = {
  orders: number
  grossPence: number
  refundedPence: number
  netPence: number
  averageOrderPence: number
  byStatus: Record<string, number>
  byFulfilment: Record<string, { orders: number; grossPence: number }>
  byPaymentMethod: Record<string, { orders: number; grossPence: number }>
}
type Timeline = { days: { date: string; orders: number; grossPence: number }[]; byHour: { hour: number; orders: number; grossPence: number }[] }
type Top = { products: { productId: number | null; name: string; quantity: number; grossPence: number }[] }

function Kpi({ icon: Icon, label, value, sub, tone = 'text-gold' }: { icon: typeof Receipt; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className={cn('grid size-9 place-items-center rounded-xl bg-secondary', tone)}>
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-3 font-display text-4xl leading-none tracking-wide tabular-nums">{value}</p>
      {sub && <p className="mt-2 text-sm text-muted-foreground">{sub}</p>}
    </Card>
  )
}

/** Hand-rolled bar chart. `values` in pence; hover shows a native tooltip, keyboard-readable via the list below it. */
function BarChart({ data, format, height = 200, highlight }: { data: { key: string; label: string; value: number; title: string }[]; format: (v: number) => string; height?: number; highlight?: boolean }) {
  const id = useId().replace(/:/g, '')
  const max = Math.max(...data.map((d) => d.value), 1)
  const W = 100
  const bw = W / data.length
  const every = Math.ceil(data.length / 12)
  const peak = highlight ? data.reduce((a, b) => (b.value > a.value ? b : a), data[0]) : null
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${height / 4}`} preserveAspectRatio="none" className="h-[200px] w-full overflow-visible" role="img" aria-label="Bar chart">
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f5b83d" />
            <stop offset="100%" stopColor="#e3262f" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1="0" x2={W} y1={(height / 4) * (1 - t)} y2={(height / 4) * (1 - t)} stroke="currentColor" strokeOpacity="0.1" strokeWidth="0.15" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = d.value ? Math.max((d.value / max) * (height / 4 - 1), 0.8) : 0
          return (
            <g key={d.key}>
              <title>{d.title}</title>
              <rect x={i * bw + bw * 0.12} y={height / 4 - h} width={bw * 0.76} height={h} rx="0.6" fill={peak && d.key === peak.key && d.value > 0 ? '#f5b83d' : `url(#g${id})`} opacity={d.value ? 1 : 0.15} />
            </g>
          )
        })}
      </svg>
      <div className="mt-2 flex text-[11px] text-muted-foreground">
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 text-center" style={{ visibility: i % every === 0 ? 'visible' : 'hidden' }}>
            {d.label}
          </span>
        ))}
      </div>
      <p className="mt-1 text-right text-xs text-muted-foreground">Highest bar: {format(max)}</p>
    </div>
  )
}

export function Dashboard() {
  const { branchId, branch, can } = useAdmin()
  const { range, preset, pick, custom } = useRange('7d')
  const q = range && branchId ? qs({ ...range, branchId }) : null
  const summary = useApi<Summary>(q !== null ? `/api/admin/reports/summary${q}` : null)
  const timeline = useApi<Timeline>(q !== null ? `/api/admin/reports/timeline${q}` : null)
  const top = useApi<Top>(q !== null ? `/api/admin/reports/top-products${q}&limit=8` : null)
  const [metric, setMetric] = useState<'gross' | 'orders'>('gross')
  const s = summary.data
  const t = timeline.data
  const err = summary.error ?? timeline.error ?? top.error

  const days = (t?.days ?? []).map((d) => ({ key: d.date, label: formatDay(`${d.date}T12:00:00Z`).replace(/^\w+ /, ''), value: metric === 'gross' ? d.grossPence : d.orders, title: `${formatDay(`${d.date}T12:00:00Z`)} — ${formatPrice(d.grossPence)} · ${d.orders} order${d.orders === 1 ? '' : 's'}` }))
  const hours = (t?.byHour ?? []).slice(10, 24).map((h) => ({ key: String(h.hour), label: `${h.hour}h`, value: h.orders, title: `${String(h.hour).padStart(2, '0')}:00 — ${h.orders} order${h.orders === 1 ? '' : 's'} · ${formatPrice(h.grossPence)}` }))
  const maxQty = Math.max(...(top.data?.products ?? []).map((p) => p.quantity), 1)
  const total = (s?.byFulfilment.delivery?.orders ?? 0) + (s?.byFulfilment.collection?.orders ?? 0)

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={branch ? `${branch.name} · sales exclude cancelled, rejected and unpaid orders` : undefined}
        actions={
          can('reports:view') && range && (
            <a href={`/api/admin/orders/export${qs({ ...range, branchId })}`}>
              <Button icon={Download}>Export CSV</Button>
            </a>
          )
        }
      />
      <div className="mb-6">
        <RangePicker range={range} preset={preset} onPick={pick} onCustom={custom} />
      </div>

      {err && <ErrorNotice error={err} onRetry={() => { summary.reload(); timeline.reload(); top.reload() }} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!s ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-36" />)
        ) : (
          <>
            <Kpi icon={PoundSterling} label="Net revenue" value={formatPrice(s.netPence)} sub={`${formatPrice(s.grossPence)} gross`} />
            <Kpi icon={Receipt} label="Orders" value={String(s.orders)} sub={s.byStatus.completed ? `${s.byStatus.completed} completed` : 'none completed yet'} tone="text-sky-300" />
            <Kpi icon={TrendingUp} label="Average order" value={formatPrice(s.averageOrderPence)} tone="text-emerald-300" />
            <Kpi icon={RotateCcw} label="Refunded" value={formatPrice(s.refundedPence)} sub={`${(s.byStatus.cancelled ?? 0) + (s.byStatus.rejected ?? 0)} cancelled / rejected`} tone="text-red-300" />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Sales by day"
            actions={
              <div className="inline-flex rounded-lg border border-border bg-secondary/40 p-0.5 text-xs font-semibold">
                {(['gross', 'orders'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMetric(m)} className={cn('rounded-md px-3 py-1', metric === m ? 'bg-card ring-1 ring-border' : 'text-muted-foreground')}>
                    {m === 'gross' ? '£ Sales' : 'Orders'}
                  </button>
                ))}
              </div>
            }
          />
          <div className="p-5">{!t ? <Skeleton className="h-56" /> : days.every((d) => d.value === 0) ? <EmptyState icon={ShoppingBag} title="No sales in this period" text="Pick a longer range or wait for the first orders." /> : <BarChart data={days} format={(v) => (metric === 'gross' ? formatPrice(v) : `${v} orders`)} />}</div>
        </Card>

        <Card>
          <CardHeader title="Best sellers" subtitle="By quantity" />
          <div className="space-y-3 p-5">
            {!top.data ? (
              <Skeleton className="h-56" />
            ) : top.data.products.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No sales yet</p>
            ) : (
              top.data.products.map((p, i) => (
                <div key={p.name}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium">
                      <span className="mr-2 text-muted-foreground tabular-nums">{i + 1}</span>
                      {p.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {p.quantity} · {formatPrice(p.grossPence)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-gradient-to-r from-primary to-gold" style={{ width: `${(p.quantity / maxQty) * 100}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Busy hours" subtitle="Orders per hour of the day (UK time) — staff up for the tall bars" />
          <div className="p-5">{!t ? <Skeleton className="h-56" /> : <BarChart data={hours} format={(v) => `${v} orders`} highlight />}</div>
        </Card>

        <Card>
          <CardHeader title="How people order" />
          <div className="space-y-5 p-5">
            {!s ? (
              <Skeleton className="h-40" />
            ) : (
              <>
                <Split
                  rows={[
                    { icon: Truck, label: 'Delivery', orders: s.byFulfilment.delivery?.orders ?? 0, pence: s.byFulfilment.delivery?.grossPence ?? 0, color: 'bg-violet-400' },
                    { icon: ShoppingBag, label: 'Collection', orders: s.byFulfilment.collection?.orders ?? 0, pence: s.byFulfilment.collection?.grossPence ?? 0, color: 'bg-sky-400' },
                  ]}
                  total={total}
                />
                <Split
                  rows={[
                    { icon: CreditCard, label: 'Card', orders: s.byPaymentMethod.card?.orders ?? 0, pence: s.byPaymentMethod.card?.grossPence ?? 0, color: 'bg-emerald-400' },
                    { icon: Banknote, label: 'Cash', orders: s.byPaymentMethod.cash?.orders ?? 0, pence: s.byPaymentMethod.cash?.grossPence ?? 0, color: 'bg-amber-400' },
                  ]}
                  total={total}
                />
              </>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}

function Split({ rows, total }: { rows: { icon: typeof Truck; label: string; orders: number; pence: number; color: string }[]; total: number }) {
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-secondary">
        {rows.map((r) => (
          <div key={r.label} className={r.color} style={{ width: total ? `${(r.orders / total) * 100}%` : 0 }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2">
            <span className={cn('size-2.5 rounded-full', r.color)} />
            <r.icon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1">{r.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {r.orders} · {formatPrice(r.pence)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
