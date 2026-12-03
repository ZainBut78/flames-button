import { MessageSquareHeart } from 'lucide-react'
import type { Metadata } from 'next'
import { StoreReviewForm } from '@/components/reviews/review-form'
import { StarRow } from '@/components/reviews/star-row'
import { SiteShell } from '@/components/site-shell'
import { BUSINESS } from '@/lib/business'
import { getStoreReviews } from '@/server/services/store-reviews'

export const metadata: Metadata = {
  title: 'Customer reviews',
  description: 'See what customers say about Flames Burton in Burton-on-Trent, and leave your own review.',
  alternates: { canonical: '/reviews' },
}

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })
const SOURCE: Record<string, string> = { google: 'Google', foodhub: 'Foodhub' }

export default async function ReviewsPage() {
  const { summary, distribution, reviews } = await getStoreReviews()
  const ext = BUSINESS.externalRating

  return (
    <SiteShell>
      <div className="mx-auto max-w-6xl px-4 pt-28 pb-16 md:pt-32">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">Customer reviews</p>
        <h1 className="mt-2 font-display text-5xl uppercase leading-[0.95] md:text-7xl">
          What Burton <span className="text-primary">says</span>
        </h1>
        <p className="mt-3 max-w-xl text-muted-foreground">Honest words from people who ordered. Had a meal with us? Tell everyone how it was.</p>

        <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          {/* Summary */}
          <section aria-label="Rating summary" className="rounded-3xl border border-border bg-card p-6">
            {summary.count > 0 ? (
              <div className="flex items-center gap-6">
                <div className="text-center">
                  <p className="font-display text-7xl leading-none text-gold tabular-nums">{summary.avg.toFixed(1)}</p>
                  <StarRow value={summary.avg} size="size-5" className="mt-2" />
                  <p className="mt-1 text-xs text-muted-foreground">{summary.count} {summary.count === 1 ? 'review' : 'reviews'}</p>
                </div>
                <ul className="flex-1 space-y-1.5">
                  {distribution.map((d) => (
                    <li key={d.stars} className="flex items-center gap-2 text-xs">
                      <span className="w-3 text-muted-foreground tabular-nums">{d.stars}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                        <div className="h-full rounded-full bg-gold" style={{ width: `${(d.count / summary.count) * 100}%` }} />
                      </div>
                      <span className="w-6 text-right text-muted-foreground tabular-nums">{d.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="py-6 text-center">
                <MessageSquareHeart className="mx-auto size-12 text-gold" aria-hidden="true" />
                <p className="mt-3 font-display text-3xl uppercase">Be the first to review us</p>
                <p className="mt-1 text-sm text-muted-foreground">Your words help other people in Burton decide what to order.</p>
              </div>
            )}
            <p className="mt-5 border-t border-border pt-4 text-xs text-muted-foreground">
              Our previous ordering page on {ext.source} showed {ext.value}★ from {ext.count} reviews. New reviews on this page are checked by our team before they appear.
            </p>
          </section>

          <StoreReviewForm />
        </div>

        {reviews.length > 0 && (
          <section aria-label="Reviews" className="mt-12">
            <h2 className="mb-5 font-display text-3xl uppercase">Latest reviews</h2>
            <ul className="grid gap-4 md:grid-cols-2">
              {reviews.map((r) => (
                <li key={r.id} className="flex flex-col rounded-3xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <StarRow value={r.rating} />
                    <time dateTime={r.createdAt.toISOString()} className="text-xs text-muted-foreground">
                      {date.format(r.createdAt)}
                    </time>
                  </div>
                  <p className="mt-3 flex-1 whitespace-pre-line text-foreground/90">{r.comment}</p>
                  <p className="mt-4 text-sm font-semibold">
                    {r.authorName}
                    {SOURCE[r.source] && <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[11px] font-normal text-muted-foreground">via {SOURCE[r.source]}</span>}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SiteShell>
  )
}
