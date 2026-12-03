'use client'

import { Check, EyeOff, MessageSquareHeart, Star } from 'lucide-react'
import { useState } from 'react'
import { formatWhen } from '@/lib/format'
import { api, qs, usePaged } from './api'
import { Badge, Button, Card, EmptyState, ErrorNotice, PageHeader, SkeletonRows, Tabs, cn, useRun } from './ui'

type StoreReview = { id: number; authorName: string; rating: number; comment: string; source: string; status: 'pending' | 'published' | 'hidden'; isDemo: boolean; createdAt: string }
type DishReview = { id: number; productName: string; rating: number; comment: string | null; authorName: string; isDemo: boolean; isHidden: boolean; createdAt: string }
type StorePaged = ReturnType<typeof usePaged<StoreReview, { pendingCount: number }>>

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn('size-4', i <= n ? 'fill-gold text-gold' : 'text-muted-foreground/40')} aria-hidden="true" />
      ))}
    </span>
  )
}

export function ReviewsAdmin() {
  const [tab, setTab] = useState<'pending' | 'published' | 'hidden' | 'dishes'>('pending')
  const store = usePaged<StoreReview, { pendingCount: number }>(tab === 'dishes' ? null : `/api/admin/store-reviews${qs({ status: tab, limit: 25 })}`, 'reviews')
  const pending = store.meta?.pendingCount ?? 0
  return (
    <>
      <PageHeader title="Reviews" subtitle="Reviews left on the website appear only after you approve them." />
      <div className="mb-6">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'pending', label: 'To approve', count: pending },
            { id: 'published', label: 'Published' },
            { id: 'hidden', label: 'Hidden' },
            { id: 'dishes', label: 'Dish ratings' },
          ]}
        />
      </div>
      {tab === 'dishes' ? <Dishes /> : <StoreList tab={tab} store={store} />}
    </>
  )
}

function StoreList({ tab, store }: { tab: 'pending' | 'published' | 'hidden'; store: StorePaged }) {
  const run = useRun()
  const set = async (r: StoreReview, status: 'published' | 'hidden') => {
    const ok = await run(() => api(`/api/admin/store-reviews/${r.id}`, { method: 'PATCH', body: { status } }), status === 'published' ? 'Review published' : 'Review hidden')
    if (ok !== undefined) store.reload()
  }
  if (store.error) return <ErrorNotice error={store.error} onRetry={store.reload} />
  if (!store.items) return <Card><SkeletonRows rows={4} /></Card>
  if (store.items.length === 0)
    return (
      <Card>
        <EmptyState icon={MessageSquareHeart} title={tab === 'pending' ? 'All caught up' : 'Nothing here'} text={tab === 'pending' ? 'New reviews from the website will show up here for approval.' : undefined} />
      </Card>
    )
  return (
    <div className="space-y-3">
      {store.items.map((r) => (
        <Card key={r.id} className="p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Stars n={r.rating} />
            <span className="font-semibold">{r.authorName}</span>
            <span className="text-sm text-muted-foreground">{formatWhen(r.createdAt)}</span>
            <Badge tone="neutral" className="capitalize">{r.source}</Badge>
            {r.isDemo && <Badge tone="amber">sample</Badge>}
          </div>
          <p className="mt-3 leading-relaxed">{r.comment}</p>
          <div className="mt-4 flex gap-2">
            {r.status !== 'published' && (
              <Button size="sm" variant="success" icon={Check} onClick={() => set(r, 'published')}>
                {r.status === 'hidden' ? 'Publish' : 'Approve'}
              </Button>
            )}
            {r.status !== 'hidden' && (
              <Button size="sm" icon={EyeOff} onClick={() => set(r, 'hidden')}>
                {r.status === 'pending' ? 'Reject' : 'Hide'}
              </Button>
            )}
          </div>
        </Card>
      ))}
      {store.hasMore && <div className="pt-2 text-center"><Button loading={store.more} onClick={store.loadMore}>Load more</Button></div>}
    </div>
  )
}

function Dishes() {
  const run = useRun()
  const list = usePaged<DishReview>('/api/admin/reviews?limit=25', 'reviews')
  const toggle = async (r: DishReview) => {
    const ok = await run(() => api(`/api/admin/reviews/${r.id}`, { method: 'PATCH', body: { hidden: !r.isHidden } }), r.isHidden ? 'Review shown' : 'Review hidden')
    if (ok !== undefined) list.reload()
  }
  if (list.error) return <ErrorNotice error={list.error} onRetry={list.reload} />
  if (!list.items) return <Card><SkeletonRows rows={5} /></Card>
  if (list.items.length === 0) return <Card><EmptyState icon={MessageSquareHeart} title="No dish ratings yet" /></Card>
  return (
    <div className="space-y-3">
      {list.items.map((r) => (
        <Card key={r.id} className={cn('flex flex-wrap items-center gap-4 p-4', r.isHidden && 'opacity-60')}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars n={r.rating} />
              <span className="font-semibold">{r.productName}</span>
              <span className="text-sm text-muted-foreground">by {r.authorName} · {formatWhen(r.createdAt)}</span>
              {r.isDemo && <Badge tone="amber">sample</Badge>}
              {r.isHidden && <Badge tone="red">hidden</Badge>}
            </div>
            {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
          </div>
          <Button size="sm" icon={r.isHidden ? Check : EyeOff} onClick={() => toggle(r)}>
            {r.isHidden ? 'Show' : 'Hide'}
          </Button>
        </Card>
      ))}
      {list.hasMore && <div className="pt-2 text-center"><Button loading={list.more} onClick={list.loadMore}>Load more</Button></div>}
    </div>
  )
}
