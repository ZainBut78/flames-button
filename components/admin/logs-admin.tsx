'use client'

import { Mail, RotateCcw, ScrollText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatWhen } from '@/lib/format'
import { api, qs, usePaged } from './api'
import { Badge, Button, Card, EmptyState, ErrorNotice, Input, PageHeader, Select, SkeletonRows, tableCls, useRun } from './ui'

// ── Email log ───────────────────────────────────────────────────────────

type EmailRow = { id: number; toEmail: string; template: string; status: 'pending' | 'sending' | 'sent' | 'failed'; attempts: number; lastError: string | null; sentAt: string | null; createdAt: string }
const EMAIL_TONE = { pending: 'amber', sending: 'blue', sent: 'green', failed: 'red' } as const
const TEMPLATE_LABEL: Record<string, string> = {
  order_confirmation: 'Order confirmation',
  order_accepted: 'Order accepted',
  order_ready: 'Ready to collect',
  order_out_for_delivery: 'Out for delivery',
  order_cancelled: 'Order cancelled',
  verify_email: 'Verify email',
  reset_password: 'Password reset',
  staff_invite: 'Staff invite',
}

export function EmailsAdmin() {
  const run = useRun()
  const [status, setStatus] = useState('')
  const [to, setTo] = useState('')
  const [dTo, setDTo] = useState('')
  useEffect(() => {
    const t = window.setTimeout(() => setDTo(to.trim()), 350)
    return () => window.clearTimeout(t)
  }, [to])
  const list = usePaged<EmailRow>(`/api/admin/emails${qs({ status, to: dTo, limit: 25 })}`, 'emails')

  return (
    <>
      <PageHeader title="Email log" subtitle="Order updates and account emails sent to customers. Failed ones can be retried." />
      <Card>
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-[1fr_200px]">
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Recipient email starts with…" aria-label="Recipient" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">Any status</option>
            <option value="failed">Failed</option>
            <option value="pending">Waiting</option>
            <option value="sent">Sent</option>
          </Select>
        </div>
        {list.error && <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>}
        {!list.items && !list.error && <SkeletonRows rows={8} />}
        {list.items && list.items.length === 0 && <EmptyState icon={Mail} title="No emails" />}
        {list.items && list.items.length > 0 && (
          <div className={tableCls.wrap}>
            <table className={tableCls.table}>
              <thead><tr>{['When', 'To', 'Email', 'Status', ''].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
              <tbody>
                {list.items.map((e) => (
                  <tr key={e.id} className={tableCls.tr}>
                    <td className={`${tableCls.td} whitespace-nowrap text-muted-foreground`}>{formatWhen(e.createdAt)}</td>
                    <td className={tableCls.td}>{e.toEmail}</td>
                    <td className={tableCls.td}>{TEMPLATE_LABEL[e.template] ?? e.template}</td>
                    <td className={tableCls.td}>
                      <Badge tone={EMAIL_TONE[e.status]} className="capitalize">{e.status}</Badge>
                      {e.status === 'failed' && e.lastError && <p className="mt-1 max-w-xs truncate text-xs text-muted-foreground" title={e.lastError}>{e.lastError}</p>}
                    </td>
                    <td className={`${tableCls.td} text-right`}>
                      {e.status === 'failed' && (
                        <Button size="sm" icon={RotateCcw} onClick={async () => { if ((await run(() => api(`/api/admin/emails/${e.id}/retry`, { method: 'POST' }), 'Queued to send again')) !== undefined) list.reload() }}>Retry</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.hasMore && <div className="border-t border-border p-4 text-center"><Button loading={list.more} onClick={list.loadMore}>Load more</Button></div>}
      </Card>
    </>
  )
}

// ── Audit log ───────────────────────────────────────────────────────────

type AuditRow = { id: number; action: string; entityType: string; entityId: string; meta: Record<string, unknown> | null; ip: string | null; createdAt: string; actorName: string | null; actorEmail: string | null }

const ACTION_LABEL: Record<string, string> = {
  'product.price_change': 'Changed a price',
  'product.update': 'Edited an item',
  'product.create': 'Added an item',
  'product.delete': 'Deleted an item',
  'product.sold_out': 'Marked sold out',
  'product.back_in_stock': 'Back in stock',
  'product.reorder': 'Reordered items',
  'category.create': 'Added a category',
  'category.update': 'Edited a category',
  'category.delete': 'Deleted a category',
  'category.reorder': 'Reordered categories',
  'order.status': 'Changed order status',
  'order.refund': 'Refunded an order',
  'orders.export': 'Exported orders',
  'user.role_change': 'Changed a role',
  'user.branches_change': 'Changed branches',
  'user.ban': 'Banned a user',
  'user.unban': 'Unbanned a user',
  'user.invite': 'Invited a team member',
  'user.invite_resend': 'Resent an invite',
  'user.password_link': 'Sent a password link',
  'branch.hours_update': 'Changed opening hours',
  'branch.closure_add': 'Added a closed day',
  'branch.closure_remove': 'Removed a closed day',
  'branch.update': 'Edited a branch',
  'branch.pause': 'Paused / resumed orders',
  'store_review.approve': 'Published a review',
  'store_review.hide': 'Hid a review',
  'email.retry': 'Retried an email',
  'upload.create': 'Uploaded an image',
}
const pretty = (a: string) => ACTION_LABEL[a] ?? a.replace(/[._]/g, ' ')

export function AuditAdmin() {
  const [type, setType] = useState('')
  const list = usePaged<AuditRow>(`/api/admin/audit-logs${qs({ entityType: type, limit: 30 })}`, 'logs')
  return (
    <>
      <PageHeader title="Audit log" subtitle="Who changed what, and when. Kept for accountability — it can’t be edited." />
      <Card>
        <div className="border-b border-border p-4 sm:max-w-xs">
          <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
            <option value="">Everything</option>
            {['order', 'product', 'category', 'branch', 'user', 'store_review', 'review', 'email', 'report', 'upload'].map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
          </Select>
        </div>
        {list.error && <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>}
        {!list.items && !list.error && <SkeletonRows rows={8} />}
        {list.items && list.items.length === 0 && <EmptyState icon={ScrollText} title="Nothing recorded yet" />}
        {list.items && list.items.length > 0 && (
          <div className={tableCls.wrap}>
            <table className={tableCls.table}>
              <thead><tr>{['When', 'Who', 'What', 'Details'].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
              <tbody>
                {list.items.map((l) => (
                  <tr key={l.id} className={tableCls.tr}>
                    <td className={`${tableCls.td} whitespace-nowrap text-muted-foreground`}>{formatWhen(l.createdAt)}</td>
                    <td className={tableCls.td}>
                      {l.actorName ? <><p className="font-medium">{l.actorName}</p><p className="text-xs text-muted-foreground">{l.actorEmail}</p></> : <span className="text-muted-foreground">System</span>}
                    </td>
                    <td className={tableCls.td}>
                      <p className="font-medium">{pretty(l.action)}</p>
                      <p className="text-xs text-muted-foreground">{l.entityType} {l.entityId}</p>
                    </td>
                    <td className={`${tableCls.td} max-w-sm`}>
                      {l.meta && Object.keys(l.meta).length > 0 ? <code className="block max-h-16 overflow-hidden text-xs break-all text-muted-foreground">{JSON.stringify(l.meta).slice(0, 200)}</code> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.hasMore && <div className="border-t border-border p-4 text-center"><Button loading={list.more} onClick={list.loadMore}>Load more</Button></div>}
      </Card>
    </>
  )
}
