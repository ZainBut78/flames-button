'use client'

import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Download, Loader2, MapPin, Package, Pencil, Plus, RotateCcw, Trash2, User } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { formatWhen } from '@/lib/format'
import { formatPrice } from '@/lib/menu'
import { STATUS_TONE } from '@/lib/order-status'
import type { OrderStatus } from '@/server/db/schema/orders'
import { useReorder } from '../checkout/reorder'

type OrderRow = { orderNumber: string; status: OrderStatus; fulfilment: 'delivery' | 'collection'; totalPence: number; paymentMethod: string; createdAt: string }
type OrderDetail = { trackingToken: string; items: { productId: number | null; productName: string; quantity: number; lineTotalPence: number; modifiers: { modifierId: number | null; groupName: string; modifierName: string; priceDeltaPence: number }[] }[] }
type Address = { id: number; label: string | null; line1: string; line2: string | null; city: string; postcode: string; instructions: string | null; isDefault: boolean }
type Profile = { name: string; email: string; phone: string | null; marketingOptIn: boolean; emailVerified: boolean }

const LABEL: Record<OrderStatus, string> = { pending_payment: 'Awaiting payment', placed: 'Received', accepted: 'Accepted', preparing: 'Being cooked', ready: 'Ready', out_for_delivery: 'On the way', completed: 'Completed', cancelled: 'Cancelled', rejected: 'Cancelled', expired: 'Expired' }

const inputCls = 'h-12 w-full rounded-xl border border-border bg-secondary/60 px-4 outline-none transition-[border-color,box-shadow] focus:border-primary focus:bg-background focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)]'

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; data: T; error?: { message: string; fields?: Record<string, string[]> } }> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const body = await r.json().catch(() => ({}))
  return r.ok ? { ok: true, data: body as T } : { ok: false, data: body as T, error: body?.error }
}

export function AccountClient() {
  const router = useRouter()
  const { data: session, isPending } = authClient.useSession()
  const [tab, setTab] = useState<'orders' | 'details' | 'addresses'>('orders')

  useEffect(() => {
    if (!isPending && !session) router.replace('/sign-in?next=%2Faccount')
  }, [isPending, session, router])

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-36 pb-24" aria-busy="true">
        <div className="skeleton h-12 w-1/2 rounded-xl" />
        <div className="skeleton mt-6 h-40 w-full rounded-3xl" />
      </div>
    )
  }

  const tabs = [
    ['orders', 'Orders', Package],
    ['details', 'My details', User],
    ['addresses', 'Addresses', MapPin],
  ] as const
  return (
    <div className="mx-auto max-w-3xl px-4 pt-28 pb-24 md:pt-32">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">My account</p>
      <h1 className="mt-2 font-display text-5xl uppercase leading-none md:text-6xl">Hi, {session.user.name.split(' ')[0]}</h1>

      <div role="tablist" className="mt-8 flex gap-2 overflow-x-auto [scrollbar-width:none]">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition-colors ${tab === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-foreground/40'}`}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'orders' && <Orders />}
        {tab === 'details' && <Details />}
        {tab === 'addresses' && <Addresses />}
      </div>
    </div>
  )
}

function Orders() {
  const [rows, setRows] = useState<OrderRow[] | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (after?: number) => {
    setLoading(true)
    const r = await api<{ orders: OrderRow[]; nextCursor: number | null }>(`/api/me/orders?limit=10${after ? `&cursor=${after}` : ''}`)
    setLoading(false)
    if (r.ok) {
      setRows((prev) => [...(after ? (prev ?? []) : []), ...r.data.orders])
      setCursor(r.data.nextCursor)
    } else setRows((p) => p ?? [])
  }, [])
  useEffect(() => void load(), [load])

  if (!rows) return <div className="skeleton h-32 w-full rounded-3xl" />
  if (rows.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-card p-10 text-center">
        <Package className="mx-auto size-12 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 font-display text-3xl uppercase">No orders yet</p>
        <p className="mt-1 text-sm text-muted-foreground">When you order, it will show up here so you can reorder in two taps.</p>
        <Link href="/#menu" className="mt-6 inline-block rounded-full bg-primary px-7 py-3.5 font-semibold uppercase tracking-wide text-primary-foreground">
          See the menu
        </Link>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {rows.map((o) => (
        <OrderCard key={o.orderNumber} order={o} />
      ))}
      {cursor && (
        <button type="button" onClick={() => load(cursor)} disabled={loading} className="mx-auto flex items-center gap-2 rounded-full border border-border px-6 py-3 text-sm font-semibold hover:border-foreground/40">
          {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Show older orders
        </button>
      )}
    </div>
  )
}

function OrderCard({ order }: { order: OrderRow }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<OrderDetail | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const reorder = useReorder()

  const toggle = async () => {
    setOpen((o) => !o)
    if (!detail) {
      const r = await api<OrderDetail>(`/api/me/orders/${order.orderNumber}`)
      if (r.ok) setDetail(r.data)
    }
  }
  return (
    <article className="rounded-3xl border border-border bg-card">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-4 p-5 text-left">
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl uppercase">{order.orderNumber}</p>
          <p className="text-sm text-muted-foreground">
            {formatWhen(order.createdAt)} · {order.fulfilment === 'delivery' ? 'Delivery' : 'Collection'}
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_TONE[order.status]}`}>{LABEL[order.status]}</span>
        <span className="font-display text-xl tabular-nums text-gold">{formatPrice(order.totalPence)}</span>
        <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="border-t border-border p-5">
              {!detail ? (
                <div className="skeleton h-16 w-full rounded-xl" />
              ) : (
                <>
                  <ul className="space-y-2 text-sm">
                    {detail.items.map((i, k) => (
                      <li key={k} className="flex justify-between gap-3">
                        <span>
                          {i.quantity} × {i.productName}
                          {i.modifiers.length > 0 && <span className="text-muted-foreground"> ({i.modifiers.map((m) => m.modifierName).join(', ')})</span>}
                        </span>
                        <span className="tabular-nums text-muted-foreground">{formatPrice(i.lineTotalPence)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Link href={`/track/${detail.trackingToken}`} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
                      Track order
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        const r = reorder(detail.items)
                        setMsg(r.skipped ? `${r.added} added. ${r.skipped} item${r.skipped > 1 ? 's are' : ' is'} no longer available.` : null)
                      }}
                      className="flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:border-gold"
                    >
                      <RotateCcw className="size-4 text-gold" aria-hidden="true" />
                      Order again
                    </button>
                  </div>
                  {msg && <p className="mt-2 text-sm text-muted-foreground">{msg}</p>}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  )
}

function Details() {
  const router = useRouter()
  const [p, setP] = useState<Profile | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [marketing, setMarketing] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    api<Profile>('/api/me').then((r) => {
      if (!r.ok) return
      setP(r.data)
      setName(r.data.name)
      setPhone(r.data.phone ?? '')
      setMarketing(r.data.marketingOptIn)
    })
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    const r = await api<Profile>('/api/me', { method: 'PATCH', body: JSON.stringify({ name, phone: phone.trim() || null, marketingOptIn: marketing }) })
    setSaving(false)
    setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: r.error?.fields ? Object.values(r.error.fields)[0][0] : (r.error?.message ?? 'Could not save.') })
  }

  if (!p) return <div className="skeleton h-64 w-full rounded-3xl" />
  return (
    <div className="space-y-6">
      <form onSubmit={save} className="space-y-4 rounded-3xl border border-border bg-card p-5 md:p-6">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Name</span>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Email</span>
          <input className={`${inputCls} opacity-60`} value={p.email} disabled />
          <span className="mt-1 block text-xs text-muted-foreground">{p.emailVerified ? 'Verified' : 'Not verified yet — check your inbox for our link.'}</span>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Mobile number</span>
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07700 900123" />
        </label>
        <label className="flex cursor-pointer items-start gap-3 text-sm text-muted-foreground">
          <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
          Send me occasional offers by email
        </label>
        {msg && (
          <p role="status" className={`text-sm ${msg.ok ? 'text-gold' : 'text-primary'}`}>
            {msg.text}
          </p>
        )}
        <button type="submit" disabled={saving} className="flex h-12 items-center gap-2 rounded-full bg-primary px-8 font-semibold uppercase tracking-wide text-primary-foreground disabled:opacity-60">
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Save changes
        </button>
      </form>

      <div className="rounded-3xl border border-border bg-card p-5 md:p-6">
        <h2 className="font-display text-2xl uppercase">Your data</h2>
        <p className="mt-1 text-sm text-muted-foreground">Download everything we hold about you, or sign out.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href="/api/me/export" className="flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:border-gold">
            <Download className="size-4 text-gold" aria-hidden="true" />
            Download my data
          </a>
          <button type="button" onClick={async () => { await authClient.signOut(); router.replace('/') }} className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:border-foreground/40">
            Sign out
          </button>
        </div>
      </div>

      <div className="rounded-3xl border border-primary/30 bg-card p-5 md:p-6">
        <h2 className="font-display text-2xl uppercase text-primary">Delete my account</h2>
        <p className="mt-1 text-sm text-muted-foreground">This removes your account and saved addresses. Past orders are kept for our accounts, without your name or contact details. This can&apos;t be undone.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input className={`${inputCls} max-w-56`} value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm" />
          <button
            type="button"
            disabled={confirmDelete !== 'DELETE' || deleting}
            onClick={async () => {
              setDeleting(true)
              const r = await api('/api/me', { method: 'DELETE' })
              if (r.ok) window.location.href = '/'
              else {
                setDeleting(false)
                setMsg({ ok: false, text: r.error?.message ?? 'Could not delete your account.' })
              }
            }}
            className="flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-primary-foreground disabled:opacity-40"
          >
            {deleting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Delete account
          </button>
        </div>
      </div>
    </div>
  )
}

const EMPTY = { label: '', line1: '', line2: '', city: 'Burton-on-Trent', postcode: '', instructions: '', isDefault: false }

function Addresses() {
  const [list, setList] = useState<Address[] | null>(null)
  const [form, setForm] = useState<(typeof EMPTY & { id?: number }) | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const r = await api<{ addresses: Address[] }>('/api/me/addresses')
    setList(r.ok ? r.data.addresses : [])
  }, [])
  useEffect(() => void load(), [load])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    setSaving(true)
    setErr(null)
    const { id, ...body } = form
    const payload = { ...body, label: body.label || null, line2: body.line2 || null, instructions: body.instructions || null }
    const r = await api(id ? `/api/me/addresses/${id}` : '/api/me/addresses', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(payload) })
    setSaving(false)
    if (!r.ok) return setErr(r.error?.fields ? Object.values(r.error.fields)[0][0] : (r.error?.message ?? 'Could not save.'))
    setForm(null)
    load()
  }

  if (!list) return <div className="skeleton h-40 w-full rounded-3xl" />
  return (
    <div className="space-y-3">
      {list.map((a) => (
        <div key={a.id} className="flex items-start gap-4 rounded-3xl border border-border bg-card p-5">
          <MapPin className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">
              {a.label || 'Address'} {a.isDefault && <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-[11px] text-gold">Default</span>}
            </p>
            <p className="text-muted-foreground">
              {a.line1}
              {a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.postcode}
            </p>
          </div>
          <button type="button" onClick={() => setForm({ id: a.id, label: a.label ?? '', line1: a.line1, line2: a.line2 ?? '', city: a.city, postcode: a.postcode, instructions: a.instructions ?? '', isDefault: a.isDefault })} className="grid size-9 place-items-center rounded-full hover:bg-secondary">
            <Pencil className="size-4" aria-hidden="true" />
            <span className="sr-only">Edit address</span>
          </button>
          <button type="button" onClick={async () => { if (confirm('Delete this address?')) { await api(`/api/me/addresses/${a.id}`, { method: 'DELETE' }); load() } }} className="grid size-9 place-items-center rounded-full hover:bg-secondary">
            <Trash2 className="size-4" aria-hidden="true" />
            <span className="sr-only">Delete address</span>
          </button>
        </div>
      ))}

      {form ? (
        <form onSubmit={save} className="space-y-4 rounded-3xl border border-gold/40 bg-card p-5 md:p-6">
          <h2 className="font-display text-2xl uppercase">{form.id ? 'Edit address' : 'New address'}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <input className={inputCls} placeholder="Label (Home, Work…)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} maxLength={40} />
            <input className={`${inputCls} uppercase`} placeholder="Postcode" value={form.postcode} onChange={(e) => setForm({ ...form, postcode: e.target.value })} maxLength={9} required />
            <input className={`${inputCls} sm:col-span-2`} placeholder="Address line 1" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} required />
            <input className={`${inputCls} sm:col-span-2`} placeholder="Address line 2 (optional)" value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} />
            <input className={inputCls} placeholder="Town / city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            <input className={inputCls} placeholder="Delivery instructions (optional)" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} maxLength={300} />
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-sm text-muted-foreground">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="size-4 accent-[var(--primary)]" />
            Make this my default address
          </label>
          {err && <p role="alert" className="text-sm text-primary">{err}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={saving} className="flex h-12 items-center gap-2 rounded-full bg-primary px-8 font-semibold uppercase tracking-wide text-primary-foreground disabled:opacity-60">
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Save address
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-full border border-border px-6 font-semibold hover:border-foreground/40">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setForm({ ...EMPTY })} className="flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-border p-5 font-semibold text-muted-foreground transition-colors hover:border-gold hover:text-foreground">
          <Plus className="size-5" aria-hidden="true" />
          Add an address
        </button>
      )}
    </div>
  )
}
