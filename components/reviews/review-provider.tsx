'use client'

import { AnimatePresence, motion } from 'motion/react'
import { Check, Loader2, Star, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { MenuItem } from '@/lib/menu'
import { FoodImage } from '../menu/food-image'

type Summary = { avg: number; count: number }
type ReviewsCtx = { open: (item: MenuItem) => void; ratingFor: (item: MenuItem) => Summary | null }

const Ctx = createContext<ReviewsCtx | null>(null)
export const useReviews = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useReviews must be used inside ReviewsProvider')
  return c
}

/** Holds the review popup and any ratings submitted this session (so cards update instantly). */
export function ReviewsProvider({ children }: { children: React.ReactNode }) {
  const [item, setItem] = useState<MenuItem | null>(null)
  const [local, setLocal] = useState<Record<string, Summary>>({})
  const ratingFor = useCallback((i: MenuItem) => local[i.id] ?? i.rating ?? null, [local])
  const value = useMemo<ReviewsCtx>(() => ({ open: setItem, ratingFor }), [ratingFor])
  return (
    <Ctx.Provider value={value}>
      {children}
      <AnimatePresence>
        {item && <ReviewDialog key={item.id} item={item} onClose={() => setItem(null)} onRated={(s) => setLocal((l) => ({ ...l, [item.id]: s }))} />}
      </AnimatePresence>
    </Ctx.Provider>
  )
}

/** Compact "★ 4.6 (128)" — or "Rate it" — that opens the popup. */
export function RatingButton({ item, className = '' }: { item: MenuItem; className?: string }) {
  const { open, ratingFor } = useReviews()
  const r = ratingFor(item)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        open(item)
      }}
      className={`inline-flex items-center gap-1 rounded-full border border-gold/25 bg-gold/10 px-2 py-0.5 text-xs font-semibold text-gold transition-colors hover:border-gold/60 hover:bg-gold/20 ${className}`}
    >
      <Star className="size-3.5" fill="currentColor" aria-hidden="true" />
      {r && r.count > 0 ? (
        <>
          <span className="tabular-nums">{r.avg.toFixed(1)}</span>
          <span className="font-normal text-foreground/60 tabular-nums">({r.count})</span>
        </>
      ) : (
        <span>Rate it</span>
      )}
      <span className="sr-only">— see reviews and rate {item.name}</span>
    </button>
  )
}

const LABELS = ['', 'Terrible', 'Not great', 'OK', 'Good', 'Amazing']

type Data = {
  summary: Summary
  distribution: { stars: number; count: number }[]
  reviews: { id: number; rating: number; comment: string | null; authorName: string; createdAt: string; isDemo?: boolean }[]
}

function Stars({ value, size = 'size-4' }: { value: number; size?: string }) {
  return (
    <span className="inline-flex text-gold" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={size} fill={s <= Math.round(value) ? 'currentColor' : 'none'} aria-hidden="true" />
      ))}
    </span>
  )
}

const ago = (iso: string) => {
  const d = (Date.now() - new Date(iso).getTime()) / 86_400_000
  if (d < 1) return 'today'
  if (d < 2) return 'yesterday'
  if (d < 30) return `${Math.floor(d)} days ago`
  return new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}

function ReviewDialog({ item, onClose, onRated }: { item: MenuItem; onClose: () => void; onRated: (s: Summary) => void }) {
  const [data, setData] = useState<Data | null>(null)
  const [stars, setStars] = useState(0)
  const [hover, setHover] = useState(0)
  const [name, setName] = useState('')
  const [comment, setComment] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const firstStar = useRef<HTMLButtonElement>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/products/${item.productId}/reviews`)
      if (r.ok) setData(await r.json())
    } catch {}
  }, [item.productId])

  useEffect(() => {
    load()
    firstStar.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [load, onClose])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stars) return setError('Tap a star to rate it first.')
    setState('sending')
    setError(null)
    try {
      const r = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: item.productId, rating: stars, comment: comment || null, name: name || null }),
      })
      const body = await r.json().catch(() => null)
      if (!r.ok) throw new Error(body?.error?.message ?? 'Could not send your rating. Please try again.')
      onRated(body.rating)
      setState('done')
      load()
    } catch (err) {
      setError((err as Error).message)
      setState('idle')
    }
  }

  const shown = hover || stars
  const summary = data?.summary ?? (item.rating ? item.rating : { avg: 0, count: 0 })

  return (
    <div className="fixed inset-0 z-[65] grid place-items-center p-4">
      <motion.div className="absolute inset-0 bg-black/75 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-title"
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
        initial={{ opacity: 0, y: 30, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      >
        <div className="relative h-36 shrink-0 overflow-hidden">
          <FoodImage src={item.image} alt="" category={item.category} name={item.name} sizes="512px" />
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
          <button type="button" onClick={onClose} className="absolute top-3 right-3 z-10 grid size-9 place-items-center rounded-full bg-black/60 backdrop-blur hover:bg-black/80">
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
          <h2 id="review-title" className="absolute bottom-2 left-5 right-14 z-10 font-display text-2xl uppercase leading-tight">
            {item.name}
          </h2>
        </div>

        <div className="overflow-y-auto px-5 pb-5">
          {/* Summary */}
          <div className="flex items-center gap-5 border-b border-border py-4">
            <div className="text-center">
              <p className="font-display text-5xl leading-none text-gold tabular-nums">{summary.count ? summary.avg.toFixed(1) : '—'}</p>
              <Stars value={summary.avg} />
              <p className="mt-1 text-xs text-muted-foreground">{summary.count ? `${summary.count} ratings` : 'No ratings yet'}</p>
            </div>
            <ul className="flex-1 space-y-1">
              {(data?.distribution ?? [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: 0 }))).map((d) => (
                <li key={d.stars} className="flex items-center gap-2 text-xs">
                  <span className="w-3 text-muted-foreground tabular-nums">{d.stars}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                    <motion.div
                      className="h-full rounded-full bg-gold"
                      initial={{ width: 0 }}
                      animate={{ width: `${summary.count ? (d.count / summary.count) * 100 : 0}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut' }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Rate */}
          <AnimatePresence mode="wait">
            {state === 'done' ? (
              <motion.div key="done" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-2 py-6 text-center">
                <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }} className="grid size-14 place-items-center rounded-full bg-gold text-background">
                  <Check className="size-8" aria-hidden="true" />
                </motion.span>
                <p className="font-display text-2xl uppercase">Thanks for rating!</p>
                <p className="text-sm text-muted-foreground">Your {stars}-star rating helps other customers choose.</p>
              </motion.div>
            ) : (
              <motion.form key="form" onSubmit={submit} className="space-y-3 py-4" exit={{ opacity: 0 }}>
                <p className="text-sm font-semibold">Rate this dish</p>
                <div className="flex items-center gap-3" onMouseLeave={() => setHover(0)}>
                  <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <motion.button
                        key={s}
                        ref={s === 1 ? firstStar : undefined}
                        type="button"
                        role="radio"
                        aria-checked={stars === s}
                        aria-label={`${s} star${s > 1 ? 's' : ''} — ${LABELS[s]}`}
                        onMouseEnter={() => setHover(s)}
                        onClick={() => setStars(s)}
                        whileHover={{ scale: 1.2, rotate: -8 }}
                        whileTap={{ scale: 0.85 }}
                        animate={stars === s ? { scale: [1, 1.35, 1] } : undefined}
                        className="text-gold"
                      >
                        <Star className="size-9" fill={s <= shown ? 'currentColor' : 'none'} strokeWidth={1.6} aria-hidden="true" />
                      </motion.button>
                    ))}
                  </div>
                  <span className="min-w-20 text-sm font-semibold text-gold">{LABELS[shown]}</span>
                </div>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  placeholder="Your name (optional)"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
                />
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="What did you think? (optional)"
                  className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
                />
                {error && <p className="text-sm text-primary">{error}</p>}
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={state === 'sending'}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 font-semibold uppercase tracking-wide text-primary-foreground disabled:opacity-60"
                >
                  {state === 'sending' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  Submit rating
                </motion.button>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Latest reviews */}
          {data && data.reviews.length > 0 && (
            <section className="border-t border-border pt-4">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">Latest reviews</h3>
              <ul className="space-y-3">
                {data.reviews.map((r) => (
                  <li key={r.id} className="rounded-2xl bg-secondary/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{r.authorName}</span>
                      <span className="text-xs text-muted-foreground">{ago(r.createdAt)}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Stars value={r.rating} size="size-3.5" />
                    </div>
                    {r.comment && <p className="mt-1.5 text-sm text-foreground/85">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </motion.div>
    </div>
  )
}
