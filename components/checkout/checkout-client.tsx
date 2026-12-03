'use client'

import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle, Banknote, Clock, CreditCard, Loader2, Lock, MapPin, ShoppingBag, Store, Truck } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { formatTime } from '@/lib/format'
import { formatPrice, unitPrice } from '@/lib/menu'
import { isValidPostcode } from '@/server/lib/postcode'
import { isOpenAt, localParts, type OpeningSlot } from '@/server/lib/time'
import { useCart } from '../cart/cart-provider'
import { FoodImage } from '../menu/food-image'

type Branch = { id: number; name: string; phone: string; line1: string; city: string; postcode: string; hours: OpeningSlot[]; acceptsDelivery: boolean; acceptsCollection: boolean; acceptingOrders: boolean; prepTimeMinutes: number }
type Quote = { totalPence: number; subtotalPence: number; deliveryFeePence: number; minOrderPence: number; meetsMinimum: boolean; estimatedReadyAt: string; etaMinutes: number }
type ApiError = { code: string; message: string; fields?: Record<string, string[]>; details?: { issues?: { code: string; line?: number }[]; minOrderPence?: number } }
type SavedAddress = { id: number; label: string | null; line1: string; line2: string | null; city: string; postcode: string; instructions: string | null }

const SLOT = 15 * 60_000

const input = 'h-12 w-full rounded-xl border border-border bg-secondary/60 px-4 outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus:border-primary focus:bg-background focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)]'

// NOTE: these live at module level on purpose. Declared inside the page component they would be
// re-created on every keystroke, remounting the inputs and dropping focus.
function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {error && <span className="mt-1 block text-sm text-primary">{error}</span>}
    </label>
  )
}

function Card({ icon: Icon, title, children }: { icon: typeof Truck; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-5 md:p-6">
      <h2 className="mb-4 flex items-center gap-2.5 font-display text-2xl uppercase">
        <Icon className="size-5 text-gold" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  )
}


/** Times a customer can schedule for: every 15 min over the next ~26 hours, only when the shop is open. */
function buildSlots(branch: Branch, now: number) {
  const first = Math.ceil((now + (branch.prepTimeMinutes + 15) * 60_000) / SLOT) * SLOT
  const out: { value: string; label: string; day: string }[] = []
  const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'short' })
  const today = localParts(new Date(now)).date
  for (let i = 0; i < 104; i++) {
    const d = new Date(first + i * SLOT)
    if (!isOpenAt(branch.hours, [], d)) continue
    const day = localParts(d).date === today ? 'Today' : dayFmt.format(d)
    out.push({ value: d.toISOString(), label: formatTime(d), day })
  }
  return out
}

export function CheckoutClient({ branch, cardEnabled }: { branch: Branch; cardEnabled: boolean }) {
  const router = useRouter()
  const { lines, clear, setQty } = useCart()
  const { data: session } = authClient.useSession()

  const [fulfilment, setFulfilment] = useState<'delivery' | 'collection'>(branch.acceptsDelivery ? 'delivery' : 'collection')
  const [payment, setPayment] = useState<'cash' | 'card'>(cardEnabled ? 'card' : 'cash')
  const [schedule, setSchedule] = useState('asap')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [line1, setLine1] = useState('')
  const [line2, setLine2] = useState('')
  const [city, setCity] = useState(branch.city)
  const [postcode, setPostcode] = useState('')
  const [instructions, setInstructions] = useState('')
  const [notes, setNotes] = useState('')
  const [saved, setSaved] = useState<SavedAddress[]>([])
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteError, setQuoteError] = useState<ApiError | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<ApiError | null>(null)
  // 0 until the page is in the browser (a changing clock can't be part of the pre-built page)
  const [now, setNow] = useState(0)
  const idem = useRef<{ sig: string; key: string }>({ sig: '', key: '' })

  // Clock for opening hours and slots (re-checked each minute).
  useEffect(() => {
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])

  // Prefill from the signed-in account.
  const filled = useRef(false)
  useEffect(() => {
    if (!session || filled.current) return
    filled.current = true
    const u = session.user as { name?: string; email?: string; phone?: string | null }
    setName((v) => v || u.name || '')
    setEmail((v) => v || u.email || '')
    setPhone((v) => v || u.phone || '')
    fetch('/api/me/addresses')
      .then((r) => (r.ok ? r.json() : { addresses: [] }))
      .then((d: { addresses: SavedAddress[] }) => {
        setSaved(d.addresses)
        const def = d.addresses[0]
        if (def && !line1) useAddress(def)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])

  function useAddress(a: SavedAddress) {
    setLine1(a.line1)
    setLine2(a.line2 ?? '')
    setCity(a.city)
    setPostcode(a.postcode)
    setInstructions(a.instructions ?? '')
  }

  const openNow = now === 0 ? true : branch.acceptingOrders && isOpenAt(branch.hours, [], new Date(now))
  const slots = useMemo(() => (now === 0 ? [] : buildSlots(branch, now)), [branch, Math.floor(now / SLOT)]) // eslint-disable-line react-hooks/exhaustive-deps
  // Closed right now → the customer must pick a time.
  useEffect(() => {
    if (!openNow && schedule === 'asap' && slots[0]) setSchedule(slots[0].value)
  }, [openNow, schedule, slots])

  const items = useMemo(() => lines.map((l) => ({ productId: l.item.productId, quantity: l.qty, modifierIds: l.options.map((o) => o.id) })), [lines])
  const postcodeOk = isValidPostcode(postcode)
  const canQuote = items.length > 0 && (fulfilment === 'collection' || postcodeOk)

  // Live, server-priced quote (never trust the browser's own sums).
  useEffect(() => {
    if (!canQuote) {
      setQuote(null)
      setQuoteError(null)
      return
    }
    const ctrl = new AbortController()
    setQuoting(true)
    const t = window.setTimeout(async () => {
      try {
        const r = await fetch('/api/checkout/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId: branch.id, fulfilment, postcode: fulfilment === 'delivery' ? postcode : undefined, items, scheduledFor: schedule === 'asap' ? undefined : schedule }),
          signal: ctrl.signal,
        })
        const body = await r.json()
        if (r.ok) {
          setQuote(body)
          setQuoteError(null)
        } else {
          setQuote(null)
          setQuoteError(body.error)
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setQuoteError({ code: 'INTERNAL', message: 'Could not check your order. Please try again.' })
      } finally {
        if (!ctrl.signal.aborted) setQuoting(false)
      }
    }, 350)
    return () => {
      window.clearTimeout(t)
      ctrl.abort()
    }
  }, [canQuote, items, fulfilment, postcode, schedule, branch.id])

  const fieldErr = (k: string) => submitError?.fields?.[k]?.[0]
  const delivery = fulfilment === 'delivery'
  const contactOk = name.trim().length >= 1 && /\S+@\S+\.\S+/.test(email) && phone.replace(/\D/g, '').length >= 10
  const addressOk = !delivery || (line1.trim() && city.trim() && postcodeOk)
  const canPlace = !!quote && quote.meetsMinimum && contactOk && !!addressOk && !submitting && (openNow || schedule !== 'asap')

  const place = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canPlace) return
    setSubmitting(true)
    setSubmitError(null)
    const payload = {
      branchId: branch.id,
      fulfilment,
      paymentMethod: payment,
      customer: { name: name.trim(), email: email.trim(), phone },
      address: delivery ? { line1: line1.trim(), line2: line2.trim() || null, city: city.trim(), postcode, instructions: instructions.trim() || null } : undefined,
      notes: notes.trim() || null,
      scheduledFor: schedule === 'asap' ? null : schedule,
      items,
    }
    // Same details → same idempotency key, so a double-click or retry can never create two orders.
    const sig = JSON.stringify(payload)
    if (idem.current.sig !== sig) idem.current = { sig, key: crypto.randomUUID().replace(/-/g, '') }
    try {
      const r = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, idempotencyKey: idem.current.key }) })
      const body = await r.json()
      if (!r.ok) {
        setSubmitError(body.error)
        if (body.error?.code === 'PAYMENT_UNAVAILABLE') setPayment('cash')
        setSubmitting(false)
        return
      }
      const token = String(body.trackingUrl).split('/').pop()
      clear()
      router.push(`/track/${token}`)
    } catch {
      setSubmitError({ code: 'INTERNAL', message: 'Could not place your order. Check your connection and try again.' })
      setSubmitting(false)
    }
  }

  if (lines.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-36 pb-24 text-center">
        <ShoppingBag className="mx-auto size-14 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-4 font-display text-5xl uppercase">Your basket is empty</h1>
        <p className="mt-2 text-muted-foreground">Add something hot and come back to check out.</p>
        <Link href="/#menu" className="mt-8 inline-block rounded-full bg-primary px-8 py-4 font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30">
          Browse the menu
        </Link>
      </div>
    )
  }

  const issues = quoteError?.code === 'CART_INVALID' ? (quoteError.details?.issues ?? []) : []
  const removeBad = () => {
    issues.forEach((i) => {
      const l = i.line !== undefined ? lines[i.line] : null
      if (l) setQty(l.key, 0)
    })
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pt-28 pb-24 md:pt-32">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">Checkout</p>
      <h1 className="mt-2 font-display text-5xl uppercase leading-none md:text-6xl">Nearly there</h1>

      <form onSubmit={place} className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]" noValidate>
        <div className="space-y-6">
          {!openNow && (
            <p className="flex items-start gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
              {branch.acceptingOrders ? "We're closed right now — choose a time below and we'll have it ready then." : "We're not taking orders at the moment — you can schedule one for later below."}
            </p>
          )}

          <Card icon={Truck} title="How would you like it?">
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Delivery or collection">
              {(
                [
                  ['delivery', 'Delivery', Truck, branch.acceptsDelivery],
                  ['collection', 'Collection', Store, branch.acceptsCollection],
                ] as const
              ).map(([v, label, Icon, enabled]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={fulfilment === v}
                  disabled={!enabled}
                  onClick={() => setFulfilment(v)}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 px-3 py-4 font-semibold transition-colors disabled:opacity-40 ${fulfilment === v ? 'border-primary bg-primary/10' : 'border-border bg-secondary/40 hover:border-foreground/30'}`}
                >
                  <Icon className={`size-6 ${fulfilment === v ? 'text-primary' : 'text-gold'}`} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </Card>

          {delivery ? (
            <Card icon={MapPin} title="Delivery address">
              {saved.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {saved.map((a) => (
                    <button key={a.id} type="button" onClick={() => useAddress(a)} className="rounded-full border border-border px-3.5 py-1.5 text-sm hover:border-primary">
                      {a.label || a.line1}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="Address line 1" error={fieldErr('address.line1')}>
                    <input className={input} value={line1} onChange={(e) => setLine1(e.target.value)} autoComplete="address-line1" placeholder="House number and street" />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Address line 2 (optional)">
                    <input className={input} value={line2} onChange={(e) => setLine2(e.target.value)} autoComplete="address-line2" placeholder="Flat, building…" />
                  </Field>
                </div>
                <Field label="Town / city" error={fieldErr('address.city')}>
                  <input className={input} value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                </Field>
                <Field label="Postcode" error={fieldErr('address.postcode') ?? (postcode.length > 4 && !postcodeOk ? 'Enter a valid UK postcode' : quoteError?.code === 'OUT_OF_AREA' ? quoteError.message : undefined)}>
                  <input className={`${input} uppercase`} value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" placeholder="DE14 2LA" maxLength={9} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Delivery instructions (optional)">
                    <input className={input} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Gate code, leave with neighbour…" maxLength={300} />
                  </Field>
                </div>
              </div>
            </Card>
          ) : (
            <Card icon={Store} title="Collect from">
              <p className="font-semibold">{branch.name}</p>
              <p className="text-sm text-muted-foreground">
                {branch.line1}, {branch.city}, {branch.postcode}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">Usually ready in about {branch.prepTimeMinutes} minutes.</p>
            </Card>
          )}

          <Card icon={Clock} title="When?">
            <select
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              aria-label="When do you want it?"
              className={`${input} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23c9b3a1%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:20px] bg-[right_1rem_center] bg-no-repeat pr-11`}
            >
              {openNow && <option value="asap">As soon as possible</option>}
              {[...new Set(slots.map((s) => s.day))].map((day) => (
                <optgroup key={day} label={day}>
                  {slots.filter((s) => s.day === day).map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {fieldErr('scheduledFor') && <p className="mt-1 text-sm text-primary">{fieldErr('scheduledFor')}</p>}
          </Card>

          <Card icon={ShoppingBag} title="Your details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" error={fieldErr('customer.name')}>
                <input className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Sam Jones" />
              </Field>
              <Field label="Mobile number" error={fieldErr('customer.phone')}>
                <input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" placeholder="07700 900123" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Email" error={fieldErr('customer.email')}>
                  <input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" placeholder="you@example.com" />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Notes for the kitchen (optional)">
                  <textarea className={`${input} h-24 resize-none py-3`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Allergies, extra sauce, no onions…" />
                </Field>
              </div>
            </div>
            {!session && (
              <p className="mt-4 text-sm text-muted-foreground">
                <Link href="/sign-in?next=%2Fcheckout" className="font-semibold text-primary hover:underline">
                  Sign in
                </Link>{' '}
                to fill this in for you and see your order history.
              </p>
            )}
          </Card>

          <Card icon={CreditCard} title="Payment">
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
              {(
                [
                  ['card', 'Pay by card', 'Securely online, with Stripe', CreditCard, cardEnabled],
                  ['cash', delivery ? 'Cash on delivery' : 'Pay when you collect', 'Have the right money ready', Banknote, true],
                ] as const
              ).map(([v, label, hint, Icon, enabled]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={payment === v}
                  disabled={!enabled}
                  onClick={() => setPayment(v)}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-colors disabled:opacity-40 ${payment === v ? 'border-primary bg-primary/10' : 'border-border bg-secondary/40 hover:border-foreground/30'}`}
                >
                  <Icon className={`size-6 shrink-0 ${payment === v ? 'text-primary' : 'text-gold'}`} aria-hidden="true" />
                  <span>
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-xs text-muted-foreground">{enabled ? hint : 'Not available right now'}</span>
                  </span>
                </button>
              ))}
            </div>
            {payment === 'card' && <p className="mt-3 text-sm text-muted-foreground">You&apos;ll enter your card on the next screen, after we receive your order.</p>}
          </Card>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <section className="rounded-3xl border border-border bg-card p-5 md:p-6" aria-label="Order summary">
            <h2 className="font-display text-2xl uppercase">Your order</h2>
            <ul className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
              {lines.map((l) => (
                <li key={l.key} className="flex gap-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-secondary">
                    <FoodImage src={l.item.image} alt="" category={l.item.category} name={l.item.name} sizes="56px" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-tight">
                      {l.qty} × {l.item.name}
                    </p>
                    {l.options.length > 0 && <p className="text-xs text-muted-foreground">{l.options.map((o) => o.name).join(' · ')}</p>}
                  </div>
                  <span className="text-sm text-gold tabular-nums">{formatPrice(unitPrice(l.item.price, l.options) * l.qty)}</span>
                </li>
              ))}
            </ul>
            <Link href="/#menu" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">
              + Add more
            </Link>

            <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{quote ? formatPrice(quote.subtotalPence) : '—'}</dd>
              </div>
              {delivery && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Delivery</dt>
                  <dd className="tabular-nums">{quote ? (quote.deliveryFeePence ? formatPrice(quote.deliveryFeePence) : 'Free') : postcodeOk ? '—' : 'Enter postcode'}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <dt className="font-semibold">Total</dt>
                <dd className="font-display text-3xl tabular-nums">{quote ? formatPrice(quote.totalPence) : '—'}</dd>
              </div>
            </dl>
            {quote && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Clock className="size-4 text-gold" aria-hidden="true" />
                {schedule === 'asap' ? `Ready in about ${Math.max(quote.etaMinutes, 5)} minutes` : `Scheduled for ${slots.find((s) => s.value === schedule)?.day ?? ''} ${formatTime(schedule)}`}
              </p>
            )}

            <div className="mt-4 space-y-2" aria-live="polite">
              {quote && !quote.meetsMinimum && (
                <p className="flex items-start gap-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2.5 text-sm">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
                  Delivery to {postcode.toUpperCase()} has a minimum order of {formatPrice(quote.minOrderPence)}. Add {formatPrice(quote.minOrderPence - quote.subtotalPence)} more.
                </p>
              )}
              {quoteError && quoteError.code !== 'OUT_OF_AREA' && quoteError.code !== 'CART_INVALID' && (
                <p role="alert" className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
                  {quoteError.message}
                </p>
              )}
              {issues.length > 0 && (
                <div role="alert" className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
                  <p className="font-semibold">Some items need attention</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {issues.map((i, k) => (
                      <li key={k}>{i.line !== undefined && lines[i.line] ? `${lines[i.line].item.name}: ${i.code === 'PRODUCT_UNAVAILABLE' ? 'no longer available' : 'please re-add it and choose your options'}` : i.code}</li>
                    ))}
                  </ul>
                  <button type="button" onClick={removeBad} className="mt-2 font-semibold text-primary hover:underline">
                    Remove these items
                  </button>
                </div>
              )}
              <AnimatePresence>
                {submitError && (
                  <motion.p role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
                    {submitError.message}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            <motion.button
              type="submit"
              disabled={!canPlace}
              whileTap={canPlace ? { scale: 0.98 } : undefined}
              className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30 transition-opacity disabled:opacity-50 disabled:shadow-none"
            >
              {submitting || quoting ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Lock className="size-4" aria-hidden="true" />}
              {submitting ? 'Placing order…' : payment === 'card' ? 'Continue to payment' : 'Place order'}
              {quote && !submitting && ` · ${formatPrice(quote.totalPence)}`}
            </motion.button>
            {!canPlace && !submitting && lines.length > 0 && <p className="mt-2 text-center text-xs text-muted-foreground">{!contactOk ? 'Add your name, email and mobile number to continue.' : !addressOk ? 'Add your delivery address and postcode to continue.' : !quote ? 'Working out your total…' : ''}</p>}
            <p className="mt-3 text-center text-xs text-muted-foreground">
              By ordering you agree to our <Link href="/policies#terms" className="underline hover:text-foreground">terms</Link> and <Link href="/policies#refunds" className="underline hover:text-foreground">refund policy</Link>.
            </p>
          </section>
        </aside>
      </form>
    </div>
  )
}
