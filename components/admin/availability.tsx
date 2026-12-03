'use client'

import { PackageCheck, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAdmin } from './admin-shell'
import { api, useApi } from './api'
import { Badge, Card, EmptyState, ErrorNotice, Input, PageHeader, Skeleton, Switch, cn, useRun } from './ui'

type Row = { id: number; name: string; categoryId: number; categoryName: string; imageUrl: string | null; isActive: boolean; isAvailable: boolean }

export function Availability() {
  const { branchId, branch } = useAdmin()
  const run = useRun()
  const { data, error, reload, setData } = useApi<{ products: Row[] }>(branchId ? `/api/admin/branches/${branchId}/availability` : null)
  const [q, setQ] = useState('')
  const [onlyOut, setOnlyOut] = useState(false)

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = (data?.products ?? []).filter((p) => p.isActive && (!term || p.name.toLowerCase().includes(term)) && (!onlyOut || !p.isAvailable))
    const map = new Map<string, Row[]>()
    for (const p of list) map.set(p.categoryName, [...(map.get(p.categoryName) ?? []), p])
    return [...map.entries()]
  }, [data, q, onlyOut])
  const outCount = data?.products.filter((p) => p.isActive && !p.isAvailable).length ?? 0

  const toggle = async (p: Row, isAvailable: boolean) => {
    setData((d) => d && { products: d.products.map((x) => (x.id === p.id ? { ...x, isAvailable } : x)) })
    const r = await run(() => api(`/api/admin/branches/${branchId}/availability`, { method: 'PATCH', body: { productId: p.id, isAvailable } }), isAvailable ? `${p.name} is back` : `${p.name} marked sold out`)
    if (r === undefined) reload()
  }

  return (
    <>
      <PageHeader title="Sold out" subtitle={`${branch?.name ?? ''} · switch off anything you’ve run out of — customers can’t order it until you switch it back on`} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item…" className="pl-9" aria-label="Find an item" />
        </div>
        <button type="button" aria-pressed={onlyOut} onClick={() => setOnlyOut((v) => !v)} className={cn('inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold', onlyOut ? 'border-primary bg-primary/15' : 'border-border bg-secondary/40 text-muted-foreground')}>
          Sold out only {outCount > 0 && <Badge tone="red">{outCount}</Badge>}
        </button>
      </div>

      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!data && !error && <Skeleton className="h-96" />}
      {data && groups.length === 0 && <Card><EmptyState icon={PackageCheck} title={onlyOut ? 'Nothing is sold out' : 'No items found'} /></Card>}
      <div className="space-y-6">
        {groups.map(([cat, rows]) => (
          <section key={cat}>
            <h2 className="mb-2 font-display text-2xl tracking-wide uppercase text-gold">{cat}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((p) => (
                <div key={p.id} className={cn('flex items-center gap-3 rounded-2xl border p-3 transition-colors', p.isAvailable ? 'border-border bg-card' : 'border-primary/40 bg-primary/10')}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.imageUrl ? <img src={p.imageUrl} alt="" className={cn('size-12 rounded-xl object-cover', !p.isAvailable && 'grayscale')} /> : <span className="size-12 rounded-xl bg-secondary" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className={cn('text-xs font-medium', p.isAvailable ? 'text-emerald-300' : 'text-red-300')}>{p.isAvailable ? 'Available' : 'Sold out'}</p>
                  </div>
                  <Switch checked={p.isAvailable} label={`${p.name} available`} onChange={(v) => toggle(p, v)} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
