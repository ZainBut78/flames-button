'use client'

import { KeyRound, Mail, Search, ShieldBan, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { formatDate, formatWhen } from '@/lib/format'
import { STATUS_LABEL } from '@/lib/order-status'
import type { OrderStatus } from '@/server/db/schema/orders'
import { useAdmin } from './admin-shell'
import { api, ApiError, qs, useApi, usePaged } from './api'
import { Badge, Button, Card, Chip, Drawer, EmptyState, ErrorNotice, Field, Input, Modal, PageHeader, Select, Skeleton, SkeletonRows, cn, tableCls, useConfirm, useRun, useToast } from './ui'

type Role = 'customer' | 'staff' | 'manager' | 'admin'
type U = { id: string; name: string; email: string; emailVerified: boolean; role: Role; phone: string | null; isBanned: boolean; createdAt: string; branchIds: number[] }
type Detail = U & { stats: { orders: number; totalSpentPence: number; lastOrderAt: string | null }; recentOrders: { orderNumber: string; status: OrderStatus; totalPence: number; fulfilment: string; createdAt: string }[]; addresses: { id: number; label: string | null; line1: string; city: string; postcode: string }[] }
type BranchLite = { id: number; name: string }

const ROLE_TONE = { customer: 'neutral', staff: 'blue', manager: 'violet', admin: 'gold' } as const
const ROLE_HELP: Record<Role, string> = {
  customer: 'Can order and see their own orders.',
  staff: 'Kitchen & counter: sees and updates orders, marks items sold out.',
  manager: 'Everything staff can do, plus cancelling, refunds, menu, branch settings and reports.',
  admin: 'Full access, including team members and the audit log.',
}

export function UsersAdmin() {
  const { me } = useAdmin()
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [role, setRole] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [invite, setInvite] = useState(false)
  const branches = useApi<{ branches: BranchLite[] }>('/api/admin/branches')
  useEffect(() => {
    const t = window.setTimeout(() => setDq(q.trim()), 350)
    return () => window.clearTimeout(t)
  }, [q])
  const list = usePaged<U>(`/api/admin/users${qs({ q: dq, role, limit: 25 })}`, 'users')

  return (
    <>
      <PageHeader title="Team & customers" subtitle="Everyone with an account" actions={<Button variant="primary" icon={UserPlus} onClick={() => setInvite(true)}>Invite team member</Button>} />
      <Card>
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-[1fr_200px]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="pl-9" aria-label="Search people" />
          </div>
          <Select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role">
            <option value="">Everyone</option>
            <option value="customer">Customers</option>
            <option value="staff">Staff</option>
            <option value="manager">Managers</option>
            <option value="admin">Admins</option>
          </Select>
        </div>
        {list.error && <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>}
        {!list.items && !list.error && <SkeletonRows rows={8} />}
        {list.items && list.items.length === 0 && <EmptyState icon={Users} title="Nobody found" />}
        {list.items && list.items.length > 0 && (
          <div className={tableCls.wrap}>
            <table className={tableCls.table}>
              <thead><tr>{['Name', 'Email', 'Role', 'Joined', ''].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
              <tbody>
                {list.items.map((u) => (
                  <tr key={u.id} onClick={() => setOpen(u.id)} className={cn(tableCls.tr, 'cursor-pointer', u.isBanned && 'opacity-60')}>
                    <td className={`${tableCls.td} font-semibold`}>{u.name}{u.id === me.user.id && <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>}</td>
                    <td className={`${tableCls.td} text-muted-foreground`}>{u.email}</td>
                    <td className={tableCls.td}><Badge tone={ROLE_TONE[u.role]} className="capitalize">{u.role}</Badge></td>
                    <td className={`${tableCls.td} whitespace-nowrap text-muted-foreground`}>{formatDate(u.createdAt)}</td>
                    <td className={tableCls.td}>{u.isBanned && <Badge tone="red">Banned</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.hasMore && <div className="border-t border-border p-4 text-center"><Button loading={list.more} onClick={list.loadMore}>Load more</Button></div>}
      </Card>
      <UserDrawer id={open} branches={branches.data?.branches ?? []} onClose={() => setOpen(null)} onChanged={list.reload} />
      <InviteModal open={invite} branches={branches.data?.branches ?? []} onClose={() => setInvite(false)} onDone={list.reload} />
    </>
  )
}

function UserDrawer({ id, branches, onClose, onChanged }: { id: string | null; branches: BranchLite[]; onClose: () => void; onChanged: () => void }) {
  const { me } = useAdmin()
  const run = useRun()
  const confirm = useConfirm()
  const toast = useToast()
  const { data, error, reload } = useApi<Detail>(id ? `/api/admin/users/${id}` : null)
  const [role, setRole] = useState<Role>('customer')
  const [bIds, setBIds] = useState<number[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const u = data && data.id === id ? data : null
  const self = u?.id === me.user.id

  useEffect(() => {
    if (u) {
      setRole(u.role)
      setBIds(u.branchIds)
    }
  }, [u])

  const done = () => {
    reload()
    onChanged()
  }
  const saveRole = async () => {
    setBusy('role')
    const r = await run(() => api(`/api/admin/users/${id}/role`, { method: 'PATCH', body: { role } }), 'Role updated')
    setBusy(null)
    if (r) done()
  }
  const saveBranches = async () => {
    setBusy('branches')
    const r = await run(() => api(`/api/admin/users/${id}/branches`, { method: 'PUT', body: { branchIds: bIds } }), 'Branches updated')
    setBusy(null)
    if (r) done()
  }
  const ban = async () => {
    if (!u) return
    const ok = await confirm({ title: u.isBanned ? `Unban ${u.name}?` : `Ban ${u.name}?`, message: u.isBanned ? 'They will be able to sign in and order again.' : 'They are signed out everywhere and can no longer sign in or order.', confirmLabel: u.isBanned ? 'Unban' : 'Ban', danger: !u.isBanned })
    if (!ok) return
    if (await run(() => api(`/api/admin/users/${id}/ban`, { method: 'PATCH', body: { banned: !u.isBanned } }), u.isBanned ? 'Unbanned' : 'Banned')) done()
  }
  const link = async () => {
    setBusy('link')
    const r = await run(() => api<{ kind: string }>(`/api/admin/users/${id}/password-link`, { method: 'POST' }))
    setBusy(null)
    if (r) toast.success(r.kind === 'invite' ? 'Invite email sent again' : 'Password reset email sent')
  }

  const isStaffRole = role === 'staff' || role === 'manager'
  const branchesDirty = JSON.stringify([...bIds].sort()) !== JSON.stringify([...(u?.branchIds ?? [])].sort())

  return (
    <Drawer open={!!id} onClose={onClose} title={u?.name ?? 'Loading…'} subtitle={u?.email} width="max-w-lg">
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!u && !error && <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>}
      {u && (
        <div className="space-y-7">
          <div className="flex flex-wrap gap-2">
            <Badge tone={ROLE_TONE[u.role]} className="capitalize">{u.role}</Badge>
            {u.isBanned && <Badge tone="red">Banned</Badge>}
            <Badge tone={u.emailVerified ? 'green' : 'amber'}>{u.emailVerified ? 'Email verified' : 'Email not verified'}</Badge>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <Stat k="Orders" v={String(u.stats.orders)} />
            <Stat k="Spent" v={formatPrice(u.stats.totalSpentPence)} />
            <Stat k="Last order" v={u.stats.lastOrderAt ? formatDate(u.stats.lastOrderAt) : '—'} />
          </dl>
          <p className="text-sm text-muted-foreground">Joined {formatDate(u.createdAt)}{u.phone && ` · ${u.phone}`}</p>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Role</h3>
            <div className="flex gap-2">
              <Select value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={self}>
                {(['customer', 'staff', 'manager', 'admin'] as Role[]).map((r) => <option key={r} value={r} className="capitalize">{r}</option>)}
              </Select>
              <Button variant="primary" disabled={self || role === u.role} loading={busy === 'role'} onClick={saveRole}>Save</Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{self ? 'You can’t change your own role.' : ROLE_HELP[role]}</p>
          </section>

          {isStaffRole && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Works at</h3>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => <Chip key={b.id} active={bIds.includes(b.id)} onClick={() => setBIds((l) => (l.includes(b.id) ? l.filter((x) => x !== b.id) : [...l, b.id]))}>{b.name}</Chip>)}
              </div>
              {u.role !== role && <p className="mt-2 text-xs text-muted-foreground">Save the role first, then choose branches.</p>}
              <Button className="mt-3" disabled={!branchesDirty || u.role !== role} loading={busy === 'branches'} onClick={saveBranches}>Save branches</Button>
            </section>
          )}

          {u.recentOrders.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Recent orders</h3>
              <ul className="divide-y divide-border/60 rounded-xl border border-border">
                {u.recentOrders.map((o) => (
                  <li key={o.orderNumber} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="font-display text-lg tracking-wide">{o.orderNumber}</span>
                    <span className="text-muted-foreground">{formatWhen(o.createdAt)}</span>
                    <span className="text-muted-foreground">{STATUS_LABEL[o.status]}</span>
                    <span className="font-semibold tabular-nums">{formatPrice(o.totalPence)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {u.addresses.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Saved addresses</h3>
              <ul className="space-y-1 text-sm text-muted-foreground">{u.addresses.map((a) => <li key={a.id}>{a.label ? `${a.label}: ` : ''}{a.line1}, {a.city}, {a.postcode}</li>)}</ul>
            </section>
          )}

          <section className="flex flex-wrap gap-2 border-t border-border pt-5">
            <Button icon={KeyRound} loading={busy === 'link'} onClick={link}>{u.role !== 'customer' && !u.emailVerified ? 'Resend invite' : 'Send password reset'}</Button>
            {!self && u.role !== 'admin' && <Button variant={u.isBanned ? 'success' : 'danger'} icon={u.isBanned ? ShieldCheck : ShieldBan} onClick={ban}>{u.isBanned ? 'Unban' : 'Ban user'}</Button>}
          </section>
        </div>
      )}
    </Drawer>
  )
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-secondary/40 px-2 py-3">
      <dd className="font-display text-2xl tracking-wide">{v}</dd>
      <dt className="text-xs text-muted-foreground">{k}</dt>
    </div>
  )
}

function InviteModal({ open, branches, onClose, onDone }: { open: boolean; branches: BranchLite[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', email: '', role: 'staff' as 'staff' | 'manager' | 'admin', branchIds: [] as number[] })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  useEffect(() => { if (open) { setF({ name: '', email: '', role: 'staff', branchIds: branches.length === 1 ? [branches[0].id] : [] }); setErr(null) } }, [open, branches])
  const fe = (k: string) => err?.fields?.[k]?.[0] ?? null
  const needsBranch = f.role !== 'admin'
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api('/api/admin/users/invite', { method: 'POST', body: { name: f.name, email: f.email, role: f.role, branchIds: needsBranch ? f.branchIds : [] } })
      toast.success(`Invite emailed to ${f.email}`)
      onDone()
      onClose()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }
  return (
    <Modal open={open} onClose={onClose} title="Invite a team member" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={Mail} loading={busy} disabled={!f.name.trim() || !f.email.trim() || (needsBranch && f.branchIds.length === 0)} onClick={save}>Send invite</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">They get an email with a link to set their own password. You never see it.</p>
        <Field label="Full name" error={fe('name')}><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email" error={fe('email')}><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Role" hint={ROLE_HELP[f.role]}>
          <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as typeof f.role })}>
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
          </Select>
        </Field>
        {needsBranch && (
          <div>
            <p className="mb-2 text-sm font-medium">Works at</p>
            <div className="flex flex-wrap gap-2">{branches.map((b) => <Chip key={b.id} active={f.branchIds.includes(b.id)} onClick={() => setF((s) => ({ ...s, branchIds: s.branchIds.includes(b.id) ? s.branchIds.filter((x) => x !== b.id) : [...s.branchIds, b.id] }))}>{b.name}</Chip>)}</div>
            {fe('branchIds') && <p className="mt-1 text-xs text-red-300">{fe('branchIds')}</p>}
          </div>
        )}
        {err && !err.fields && <p role="alert" className="text-sm text-red-300">{err.message}</p>}
      </div>
    </Modal>
  )
}
