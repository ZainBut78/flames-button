'use client'

import { Download, Inbox, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { formatWhen } from '@/lib/format'
import type { OrderStatus } from '@/server/db/schema/orders'
import { STATUS_LABEL } from '@/lib/order-status'
import { useAdmin } from './admin-shell'
import { api, qs, type ApiError } from './api'
import { OrderDrawer, StatusBadge } from './order-detail'
import { Badge, Button, Card, EmptyState, ErrorNotice, Input, PageHeader, Select, SkeletonRows, tableCls } from './ui'

const ORDER_STATUSES = Object.keys(STATUS_LABEL) as OrderStatus[]

type Row = {
  orderNumber: string
  status: OrderStatus
  fulfilment: 'delivery' | 'collection'
  paymentMethod: 'card' | 'cash'
  customerName: string
  customerPhone: string
  totalPence: number
  createdAt: string
}
type Page = { orders: (Row & { id?: number })[]; nextCursor: number | null }

export function OrderHistory() {
  const { branchId, can } = useAdmin()
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('')
  const [fulfilment, setFulfilment] = useState('')
  const [pay, setPay] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [more, setMore] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    const t = window.setTimeout(() => setDq(q.trim()), 350)
    return () => window.clearTimeout(t)
  }, [q])

  const query = useCallback(
    (cur?: number | null) => qs({ branchId, q: dq, from, to, status, fulfilment, paymentMethod: pay, limit: 25, cursor: cur ?? undefined }),
    [branchId, dq, from, to, status, fulfilment, pay],
  )

  const load = useCallback(async () => {
    if (!branchId) return
    setError(null)
    try {
      // history always searches every status unless one is chosen: a date or text filter does that implicitly, so force it
      const extra = status || dq || from || to ? '' : `&status=${ORDER_STATUSES.join(',')}`
      const d = await api<Page>(`/api/admin/orders${query()}${extra}`)
      setRows(d.orders)
      setCursor(d.nextCursor)
    } catch (e) {
      setError(e as ApiError)
      setRows([])
    }
  }, [branchId, query, status, dq, from, to])

  useEffect(() => {
    setRows(null)
    load()
  }, [load])

  const loadMore = async () => {
    if (!cursor) return
    setMore(true)
    try {
      const extra = status || dq || from || to ? '' : `&status=${ORDER_STATUSES.join(',')}`
      const d = await api<Page>(`/api/admin/orders${query(cursor)}${extra}`)
      setRows((r) => [...(r ?? []), ...d.orders])
      setCursor(d.nextCursor)
    } catch (e) {
      setError(e as ApiError)
    }
    setMore(false)
  }

  return (
    <>
      <PageHeader
        title="Order history"
        subtitle="Search any past order by number, name, phone or email"
        actions={
          can('reports:view') && (
            <a href={`/api/admin/orders/export${qs({ branchId, from, to })}`}>
              <Button icon={Download}>Export CSV</Button>
            </a>
          )
        }
      />
      <Card>
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="FB-7K3QX9, name, phone or email" className="pl-9" aria-label="Search orders" />
          </div>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">Any status</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <div className="flex gap-3">
            <Select value={fulfilment} onChange={(e) => setFulfilment(e.target.value)} aria-label="Fulfilment">
              <option value="">Both types</option>
              <option value="delivery">Delivery</option>
              <option value="collection">Collection</option>
            </Select>
            <Select value={pay} onChange={(e) => setPay(e.target.value)} aria-label="Payment">
              <option value="">Any payment</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
            </Select>
          </div>
        </div>

        {error && <div className="p-4"><ErrorNotice error={error} onRetry={load} /></div>}
        {!rows && !error && <SkeletonRows rows={8} />}
        {rows && rows.length === 0 && !error && <EmptyState icon={Inbox} title="No orders found" text="Try different filters or a wider date range." />}
        {rows && rows.length > 0 && (
          <div className={tableCls.wrap}>
            <table className={tableCls.table}>
              <thead>
                <tr>
                  {['Order', 'Placed', 'Customer', 'Type', 'Payment', 'Status', 'Total'].map((h, i) => (
                    <th key={h} className={`${tableCls.th} ${i === 6 ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.orderNumber} onClick={() => setOpen(r.orderNumber)} className={`${tableCls.tr} cursor-pointer`}>
                    <td className={`${tableCls.td} font-display text-lg tracking-wide`}>{r.orderNumber}</td>
                    <td className={`${tableCls.td} whitespace-nowrap text-muted-foreground`}>{formatWhen(r.createdAt)}</td>
                    <td className={tableCls.td}>
                      <p className="font-medium">{r.customerName}</p>
                      <p className="text-xs text-muted-foreground">{r.customerPhone}</p>
                    </td>
                    <td className={tableCls.td}>
                      <Badge tone={r.fulfilment === 'delivery' ? 'violet' : 'blue'}>{r.fulfilment === 'delivery' ? 'Delivery' : 'Collection'}</Badge>
                    </td>
                    <td className={tableCls.td}>
                      <Badge tone={r.paymentMethod === 'cash' ? 'amber' : 'green'}>{r.paymentMethod === 'cash' ? 'Cash' : 'Card'}</Badge>
                    </td>
                    <td className={tableCls.td}>
                      <StatusBadge status={r.status} />
                    </td>
                    <td className={`${tableCls.td} text-right font-semibold tabular-nums`}>{formatPrice(r.totalPence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cursor && (
          <div className="border-t border-border p-4 text-center">
            <Button loading={more} onClick={loadMore}>
              Load more
            </Button>
          </div>
        )}
      </Card>
      <OrderDrawer orderNumber={open} onClose={() => setOpen(null)} onChanged={load} canRefund={can('orders:refund')} />
    </>
  )
}
