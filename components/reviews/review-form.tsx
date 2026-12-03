'use client'

import { AnimatePresence, motion } from 'motion/react'
import { Check, Loader2, Star } from 'lucide-react'
import { useState } from 'react'

const LABELS = ['', 'Terrible', 'Not great', 'OK', 'Good', 'Amazing']

/** "Write a review" form. Reviews wait for the shop to approve them before they appear. */
export function StoreReviewForm() {
  const [stars, setStars] = useState(0)
  const [hover, setHover] = useState(0)
  const [name, setName] = useState('')
  const [comment, setComment] = useState('')
  const [trap, setTrap] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!stars) return setError('Tap a star to rate us first.')
    setState('sending')
    try {
      const r = await fetch('/api/store-reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, rating: stars, comment, company: trap }),
      })
      const body = await r.json().catch(() => null)
      if (!r.ok) throw new Error(body?.error?.fields ? Object.values<string[]>(body.error.fields)[0][0] : (body?.error?.message ?? 'Could not send your review. Please try again.'))
      setState('done')
    } catch (err) {
      setError((err as Error).message)
      setState('idle')
    }
  }

  const shown = hover || stars
  return (
    <div className="rounded-3xl border border-border bg-card p-5 md:p-6">
      <AnimatePresence mode="wait">
        {state === 'done' ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-3 py-8 text-center">
            <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }} className="grid size-16 place-items-center rounded-full bg-gold text-background">
              <Check className="size-9" aria-hidden="true" />
            </motion.span>
            <h3 className="font-display text-3xl uppercase">Thank you!</h3>
            <p className="max-w-xs text-sm text-muted-foreground">Your review has been sent. It will appear here as soon as the team has checked it.</p>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} className="space-y-4" noValidate>
            <div>
              <h3 className="font-display text-3xl uppercase leading-none">Write a review</h3>
              <p className="mt-2 text-sm text-muted-foreground">Tell other customers what you thought of your food.</p>
            </div>
            <div onMouseLeave={() => setHover(0)} className="flex items-center gap-3">
              <div role="radiogroup" aria-label="Your rating" className="flex gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <motion.button
                    key={s}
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
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Your first name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" placeholder="Sam" className="h-12 w-full rounded-xl border border-border bg-secondary/60 px-4 outline-none transition-[border-color,box-shadow] focus:border-primary focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)]" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Your review</span>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={4} placeholder="What did you order? How was it?" className="w-full resize-none rounded-xl border border-border bg-secondary/60 px-4 py-3 outline-none transition-[border-color,box-shadow] focus:border-primary focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)]" />
              <span className="mt-1 block text-right text-xs text-muted-foreground tabular-nums">{comment.length}/1000</span>
            </label>
            {/* honeypot — hidden from people, bots fill it in */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Company
                <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
              </label>
            </div>
            <AnimatePresence>
              {error && (
                <motion.p role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
            <motion.button type="submit" disabled={state === 'sending'} whileTap={{ scale: 0.98 }} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30 disabled:opacity-60">
              {state === 'sending' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Send review
            </motion.button>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  )
}
