'use client'

import { CalendarOff, Copy, MapPin, Pencil, Plus, Store, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { formatDate } from '@/lib/format'
import { useAdmin } from './admin-shell'
import { api, ApiError, inputToPence, penceToInput, useApi } from './api'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNotice, Field, IconButton, Input, Modal, MoneyInput, PageHeader, Skeleton, Switch, Tabs, cn, tableCls, useConfirm, useRun, useToast } from './ui'

type Branch = {
  id: number
  slug: string
  name: string
  phone: string
  email: string | null
  line1: string
  line2: string | null
  city: string
  postcode: string
  isActive: boolean
  acceptsDelivery: boolean
  acceptsCollection: boolean
  acceptingOrders: boolean
  prepTimeMinutes: number
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70)

export function BranchSettings() {
  const { branchId, can, reloadMe, setBranchId } = useAdmin()
  const [tab, setTab] = useState<'details' | 'hours' | 'closures' | 'zones'>('details')
  const list = useApi<{ branches: Branch[] }>('/api/admin/branches')
  const [adding, setAdding] = useState(false)
  const branch = list.data?.branches.find((b) => b.id === branchId) ?? null

  return (
    <>
      <PageHeader
        title="Branch settings"
        subtitle={branch ? `${branch.name} · ${branch.line1}, ${branch.postcode}` : undefined}
        actions={can('branches:create') && <Button icon={Plus} onClick={() => setAdding(true)}>New branch</Button>}
      />
      <div className="mb-6">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'details', label: 'Details' }, { id: 'hours', label: 'Opening hours' }, { id: 'closures', label: 'Days closed' }, { id: 'zones', label: 'Delivery areas' }]} />
      </div>
      {list.error && <ErrorNotice error={list.error} onRetry={list.reload} />}
      {!list.data && !list.error && <Skeleton className="h-96" />}
      {list.data && !branch && <Card><EmptyState icon={Store} title="No branch selected" /></Card>}
      {branch && tab === 'details' && <Details key={branch.id} branch={branch} onSaved={() => { list.reload(); reloadMe() }} />}
      {branch && tab === 'hours' && <Hours key={branch.id} branchId={branch.id} />}
      {branch && tab === 'closures' && <Closures key={branch.id} branchId={branch.id} />}
      {branch && tab === 'zones' && <Zones key={branch.id} branch={branch} />}
      <NewBranchModal open={adding} onClose={() => setAdding(false)} onCreated={(b) => { list.reload(); reloadMe(); setBranchId(b.id) }} />
    </>
  )
}

function Details({ branch, onSaved }: { branch: Branch; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState(branch)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  useEffect(() => setF(branch), [branch])
  const set = <K extends keyof Branch>(k: K, v: Branch[K]) => setF((s) => ({ ...s, [k]: v }))
  const fe = (k: string) => err?.fields?.[k]?.[0] ?? null
  const dirty = JSON.stringify(f) !== JSON.stringify(branch)

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/api/admin/branches/${branch.id}`, {
        method: 'PATCH',
        body: { name: f.name, phone: f.phone, email: f.email?.trim() || null, line1: f.line1, line2: f.line2?.trim() || null, city: f.city, postcode: f.postcode, isActive: f.isActive, acceptsDelivery: f.acceptsDelivery, acceptsCollection: f.acceptsCollection, prepTimeMinutes: f.prepTimeMinutes },
      })
      toast.success('Branch saved')
      onSaved()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader title="Contact & address" subtitle="Shown on the website, in emails and on tracking pages" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Branch name" error={fe('name')} className="sm:col-span-2"><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Phone" error={fe('phone')}><Input value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" /></Field>
          <Field label="Email (optional)" error={fe('email')}><Input value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} type="email" /></Field>
          <Field label="Address line 1" error={fe('line1')} className="sm:col-span-2"><Input value={f.line1} onChange={(e) => set('line1', e.target.value)} /></Field>
          <Field label="Address line 2 (optional)" error={fe('line2')} className="sm:col-span-2"><Input value={f.line2 ?? ''} onChange={(e) => set('line2', e.target.value)} /></Field>
          <Field label="Town / city" error={fe('city')}><Input value={f.city} onChange={(e) => set('city', e.target.value)} /></Field>
          <Field label="Postcode" error={fe('postcode')}><Input value={f.postcode} onChange={(e) => set('postcode', e.target.value.toUpperCase())} /></Field>
        </div>
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Ordering" />
          <div className="space-y-1 p-3">
            <Toggle label="Delivery" hint="Customers can order for delivery" checked={f.acceptsDelivery} onChange={(v) => set('acceptsDelivery', v)} />
            <Toggle label="Collection" hint="Customers can order for pick-up" checked={f.acceptsCollection} onChange={(v) => set('acceptsCollection', v)} />
            <Toggle label="Branch is open for business" hint="Turn off to hide this branch completely" checked={f.isActive} onChange={(v) => set('isActive', v)} />
          </div>
          <div className="border-t border-border p-5">
            <Field label="Kitchen prep time (minutes)" hint="Used for the “ready in…” estimate" error={fe('prepTimeMinutes')}>
              <Input type="number" min={5} max={180} value={f.prepTimeMinutes} onChange={(e) => set('prepTimeMinutes', Number(e.target.value))} />
            </Field>
          </div>
        </Card>
        {err && !err.fields && <p role="alert" className="rounded-xl bg-primary/15 px-4 py-3 text-sm text-red-200">{err.message}</p>}
        <Button variant="primary" size="lg" className="w-full" loading={busy} disabled={!dirty} onClick={save}>Save changes</Button>
        <p className="text-center text-xs text-muted-foreground">To pause online orders for a while, use the switch at the top of the page.</p>
      </div>
    </div>
  )
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl px-3 py-2.5">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

// ── Opening hours ───────────────────────────────────────────────────────

type Slot = { dayOfWeek: number; opensAt: string; closesAt: string }
const hhmm = (t: string) => t.slice(0, 5)

function Hours({ branchId }: { branchId: number }) {
  const run = useRun()
  const { data, error, reload } = useApi<{ hours: Slot[] }>(`/api/admin/branches/${branchId}/hours`)
  const [slots, setSlots] = useState<Slot[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (data) setSlots(data.hours.map((h) => ({ dayOfWeek: h.dayOfWeek, opensAt: hhmm(h.opensAt), closesAt: hhmm(h.closesAt) })))
  }, [data])
  if (error) return <ErrorNotice error={error} onRetry={reload} />
  if (!data) return <Skeleton className="h-96" />

  const change = (i: number, patch: Partial<Slot>) => setSlots((s) => s.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const dirty = JSON.stringify(slots) !== JSON.stringify(data.hours.map((h) => ({ dayOfWeek: h.dayOfWeek, opensAt: hhmm(h.opensAt), closesAt: hhmm(h.closesAt) })))
  const invalid = slots.some((s) => !s.opensAt || !s.closesAt || s.opensAt === s.closesAt)
  const copyMonday = () => {
    const mon = slots.filter((s) => s.dayOfWeek === 0)
    if (!mon.length) return
    setSlots(() => [...mon, ...[1, 2, 3, 4, 5, 6].flatMap((d) => mon.map((m) => ({ ...m, dayOfWeek: d })))])
  }

  return (
    <Card>
      <CardHeader title="Weekly opening hours" subtitle="Customers can only order (or schedule) while you’re open. A closing time earlier than the opening time means open past midnight." actions={<Button size="sm" icon={Copy} onClick={copyMonday} disabled={!slots.some((s) => s.dayOfWeek === 0)}>Copy Monday to all days</Button>} />
      <div className="divide-y divide-border/60">
        {DAYS.map((name, d) => {
          const mine = slots.map((s, i) => ({ s, i })).filter((x) => x.s.dayOfWeek === d)
          return (
            <div key={name} className="flex flex-wrap items-start gap-4 px-5 py-4">
              <p className="w-28 pt-2 font-semibold">{name}</p>
              <div className="min-w-0 flex-1 space-y-2">
                {mine.length === 0 && <p className="pt-2 text-sm text-muted-foreground">Closed</p>}
                {mine.map(({ s, i }) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input type="time" value={s.opensAt} onChange={(e) => change(i, { opensAt: e.target.value })} className="h-9 w-32" aria-label={`${name} opens`} />
                    <span className="text-muted-foreground">to</span>
                    <Input type="time" value={s.closesAt} onChange={(e) => change(i, { closesAt: e.target.value })} className="h-9 w-32" aria-label={`${name} closes`} />
                    <IconButton icon={X} label="Remove" onClick={() => setSlots((all) => all.filter((_, k) => k !== i))} />
                  </div>
                ))}
              </div>
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => setSlots((all) => [...all, { dayOfWeek: d, opensAt: '12:00', closesAt: '22:00' }])}>{mine.length ? 'Add a break' : 'Open'}</Button>
            </div>
          )
        })}
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-4">
        <Button disabled={!dirty} onClick={() => setSlots(data.hours.map((h) => ({ dayOfWeek: h.dayOfWeek, opensAt: hhmm(h.opensAt), closesAt: hhmm(h.closesAt) })))}>Discard</Button>
        <Button variant="primary" loading={busy} disabled={!dirty || invalid} onClick={async () => { setBusy(true); const r = await run(() => api(`/api/admin/branches/${branchId}/hours`, { method: 'PUT', body: { slots } }), 'Opening hours saved'); setBusy(false); if (r) reload() }}>Save hours</Button>
      </div>
    </Card>
  )
}

// ── Closures ────────────────────────────────────────────────────────────

function Closures({ branchId }: { branchId: number }) {
  const run = useRun()
  const { data, error, reload } = useApi<{ closures: { id: number; date: string; reason: string | null }[] }>(`/api/admin/branches/${branchId}/closures`)
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  if (error) return <ErrorNotice error={error} onRetry={reload} />
  if (!data) return <Skeleton className="h-64" />
  return (
    <Card>
      <CardHeader title="Days closed" subtitle="Bank holidays, holidays, refurbishments — no orders are accepted on these days." />
      <form className="flex flex-wrap items-end gap-3 border-b border-border p-5" onSubmit={async (e) => { e.preventDefault(); if (!date) return; const r = await run(() => api(`/api/admin/branches/${branchId}/closures`, { method: 'POST', body: { date, reason: reason.trim() || null } }), 'Day added'); if (r) { setDate(''); setReason(''); reload() } }}>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" /></Field>
        <Field label="Reason (optional)" className="min-w-52 flex-1"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Christmas Day" maxLength={200} /></Field>
        <Button type="submit" variant="primary" icon={Plus} disabled={!date}>Add</Button>
      </form>
      {data.closures.length === 0 ? <EmptyState icon={CalendarOff} title="No upcoming closures" /> : (
        <ul className="divide-y divide-border/60">
          {data.closures.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-5 py-3">
              <CalendarOff className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="font-semibold">{formatDate(`${c.date}T12:00:00Z`)}</span>
              <span className="flex-1 text-sm text-muted-foreground">{c.reason}</span>
              <IconButton icon={Trash2} label="Remove" onClick={async () => { if ((await run(() => api(`/api/admin/branches/${branchId}/closures/${c.id}`, { method: 'DELETE' }), 'Day removed')) !== undefined) reload() }} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ── Delivery zones ──────────────────────────────────────────────────────

type Zone = { id: number; postcodePrefix: string; feePence: number; minOrderPence: number; etaMinutes: number; isActive: boolean }

function Zones({ branch }: { branch: Branch }) {
  const run = useRun()
  const confirm = useConfirm()
  const { data, error, reload } = useApi<{ zones: Zone[] }>(`/api/admin/branches/${branch.id}/delivery-zones`)
  const [modal, setModal] = useState<Zone | 'new' | null>(null)
  if (error) return <ErrorNotice error={error} onRetry={reload} />
  if (!data) return <Skeleton className="h-64" />
  return (
    <Card>
      <CardHeader title="Delivery areas" subtitle="Which postcodes you deliver to, with the fee, minimum order and delivery time for each. Longer, more specific prefixes win (M14 5 beats M14 beats M)." actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => setModal('new')}>Add area</Button>} />
      {data.zones.length === 0 ? <EmptyState icon={MapPin} title="No delivery areas" text="Customers can’t choose delivery until you add at least one area." /> : (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead><tr>{['Postcode', 'Fee', 'Minimum order', 'Time', 'On', ''].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
            <tbody>
              {data.zones.map((z) => (
                <tr key={z.id} className={tableCls.tr}>
                  <td className={`${tableCls.td} font-display text-lg tracking-wide`}>{z.postcodePrefix}</td>
                  <td className={tableCls.td}>{z.feePence === 0 ? <Badge tone="green">Free</Badge> : formatPrice(z.feePence)}</td>
                  <td className={tableCls.td}>{z.minOrderPence ? formatPrice(z.minOrderPence) : '—'}</td>
                  <td className={tableCls.td}>{z.etaMinutes} min</td>
                  <td className={tableCls.td}><Switch size="sm" checked={z.isActive} label={`${z.postcodePrefix} active`} onChange={async (v) => { if ((await run(() => api(`/api/admin/branches/${branch.id}/delivery-zones/${z.id}`, { method: 'PATCH', body: { isActive: v } }))) !== undefined) reload() }} /></td>
                  <td className={`${tableCls.td} text-right`}>
                    <IconButton icon={Pencil} label="Edit" onClick={() => setModal(z)} />
                    <IconButton icon={Trash2} label="Delete" onClick={async () => { const ok = await confirm({ title: `Delete ${z.postcodePrefix}?`, message: 'Customers in this area can no longer order delivery.', confirmLabel: 'Delete', danger: true }); if (ok && (await run(() => api(`/api/admin/branches/${branch.id}/delivery-zones/${z.id}`, { method: 'DELETE' }), 'Area deleted')) !== undefined) reload() }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ZoneModal branchId={branch.id} value={modal} onClose={() => setModal(null)} onSaved={reload} />
    </Card>
  )
}

function ZoneModal({ branchId, value, onClose, onSaved }: { branchId: number; value: Zone | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ prefix: '', fee: '', min: '', eta: 30 })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const isNew = value === 'new'
  useEffect(() => {
    if (!value) return
    const z = value === 'new' ? null : value
    setF({ prefix: z?.postcodePrefix ?? '', fee: penceToInput(z?.feePence ?? 250), min: penceToInput(z?.minOrderPence ?? 1000), eta: z?.etaMinutes ?? 30 })
    setErr(null)
  }, [value])
  const fee = inputToPence(f.fee)
  const min = f.min.trim() ? inputToPence(f.min) : 0
  const save = async () => {
    if (fee === null || min === null) return
    setBusy(true)
    setErr(null)
    try {
      await api(isNew ? `/api/admin/branches/${branchId}/delivery-zones` : `/api/admin/branches/${branchId}/delivery-zones/${(value as Zone).id}`, { method: isNew ? 'POST' : 'PATCH', body: { postcodePrefix: f.prefix, feePence: fee, minOrderPence: min, etaMinutes: f.eta } })
      onSaved()
      onClose()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }
  return (
    <Modal open={!!value} onClose={onClose} title={isNew ? 'Add delivery area' : 'Edit delivery area'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.prefix.trim() || fee === null || min === null} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Postcode area" hint="A whole area (DE), outward code (DE14) or a sector (DE14 2)" error={err?.fields?.postcodePrefix?.[0]}><Input autoFocus value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value.toUpperCase() })} placeholder="DE14" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Delivery fee" error={err?.fields?.feePence?.[0]}><MoneyInput value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>
          <Field label="Minimum order" error={err?.fields?.minOrderPence?.[0]}><MoneyInput value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
        </div>
        <Field label="Delivery time (minutes)" error={err?.fields?.etaMinutes?.[0]}><Input type="number" min={5} max={180} value={f.eta} onChange={(e) => setF({ ...f, eta: Number(e.target.value) })} /></Field>
        {err && !err.fields && <p className="text-sm text-red-300">{err.message}</p>}
      </div>
    </Modal>
  )
}

function NewBranchModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (b: Branch) => void }) {
  const [f, setF] = useState({ name: '', phone: '', line1: '', city: '', postcode: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const fe = (k: string) => err?.fields?.[k]?.[0] ?? null
  useEffect(() => { if (open) { setF({ name: '', phone: '', line1: '', city: '', postcode: '' }); setErr(null) } }, [open])
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const b = await api<Branch>('/api/admin/branches', { method: 'POST', body: { ...f, slug: slugify(f.name), isActive: false } })
      onCreated(b)
      onClose()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }
  return (
    <Modal open={open} onClose={onClose} title="New branch" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={Object.values(f).some((v) => !v.trim())} onClick={save}>Create branch</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">The branch starts hidden. Add its opening hours and delivery areas, then switch it on in Details.</p>
        <Field label="Name" error={fe('name') ?? fe('slug')}><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone" error={fe('phone')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></Field>
        <Field label="Address" error={fe('line1')}><Input value={f.line1} onChange={(e) => setF({ ...f, line1: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Town / city" error={fe('city')}><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
          <Field label="Postcode" error={fe('postcode')}><Input value={f.postcode} onChange={(e) => setF({ ...f, postcode: e.target.value.toUpperCase() })} /></Field>
        </div>
        {err && !err.fields && <p className="text-sm text-red-300">{err.message}</p>}
      </div>
    </Modal>
  )
}
