'use client'

import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Minus, Plus, ShoppingBasket, Sparkles, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatPrice, type Recommendation } from '@/lib/menu'
import { FoodImage } from '../menu/food-image'
import { AnimatedPrice } from './animated-number'
import { useCart } from './cart-provider'

const GROUP_LABEL: Record<Recommendation['group'], string> = { side: 'Side', dip: 'Dip', drink: 'Drink', dessert: 'Dessert' }

/** Rank add-ons for what's in the bag: pizza → garlic bread + big bottles, burgers/kebabs → fries + cans; dips & drinks always. */
function rankAddOns(all: Recommendation[], lines: { item: { id: string; name: string; category: string } }[]) {
  const inBag = new Set(lines.map((l) => l.item.id))
  const text = lines.map((l) => `${l.item.category} ${l.item.name}`).join(' ').toLowerCase()
  const pizza = /pizza/.test(text)
  const handheld = /burger|kebab|wrap|donner|chicken|fish/.test(text)
  const hasDrink = lines.some((l) => l.item.category === 'drinks')
  const hasDip = lines.some((l) => l.item.category === 'dips')
  const hasSide = lines.some((l) => /fries|garlic bread|onion rings|wedges/i.test(l.item.name))

  const score = (r: Recommendation) => {
    let s = { dip: 3, drink: 3, side: 2, dessert: 1 }[r.group]
    const n = r.name.toLowerCase()
    if (r.group === 'drink' && hasDrink) s -= 2
    if (r.group === 'dip' && hasDip) s -= 2
    if (r.group === 'side' && hasSide) s -= 1
    if (pizza && /garlic bread/.test(n)) s += 3
    if (pizza && /1\.5l/.test(n)) s += 2
    if (handheld && /fries/.test(n)) s += 3
    if (handheld && /0\.33l|can|diet|fanta|tango/.test(n)) s += 1
    if (/garlic dip|chilli dip/.test(n)) s += 1
    return s
  }
  const ranked = all.filter((r) => !inBag.has(r.id)).sort((a, b) => score(b) - score(a))
  // Keep variety: one variant per family (e.g. one garlic bread, one fries, one 1.5l bottle) and at most 3 per group.
  const family = (r: Recommendation) => {
    const n = r.name.toLowerCase()
    if (/garlic bread/.test(n)) return 'garlic-bread'
    if (/fries/.test(n)) return 'fries'
    if (/1\.5l/.test(n)) return 'big-bottle'
    if (/milkshake/.test(n)) return 'milkshake'
    if (/ben & jerry|ben and jerry/.test(n)) return 'tub'
    return r.id
  }
  const seenFamily = new Set<string>()
  const per: Record<string, number> = {}
  return ranked
    .filter((r) => {
      const f = family(r)
      if (seenFamily.has(f)) return false
      seenFamily.add(f)
      return (per[r.group] = (per[r.group] ?? 0) + 1) <= 3
    })
    .slice(0, 10)
}

/** Right-hand basket drawer: lines, quantities, smart add-ons and checkout. */
export function CartSheet() {
  const { isOpen, close, lines, total, count, setQty, add, recommendations } = useCart()
  const closeRef = useRef<HTMLButtonElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(true)
  const addOns = useMemo(() => rankAddOns(recommendations, lines), [recommendations, lines])

  // Prev / next arrows for the add-ons rail: move one "page" (the visible width) at a time.
  const updateArrows = useCallback(() => {
    const el = rail.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])
  const slide = (dir: 1 | -1) => rail.current?.scrollBy({ left: dir * (rail.current.clientWidth - 40), behavior: 'smooth' })
  useEffect(() => {
    if (isOpen) requestAnimationFrame(updateArrows)
  }, [isOpen, addOns, updateArrows])

  useEffect(() => {
    if (!isOpen) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [isOpen, close])

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-title"
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-border bg-card text-card-foreground shadow-[-30px_0_60px_-20px_rgba(0,0,0,0.8)]"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0, right: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.x > 120 || info.velocity.x > 600) close()
            }}
          >
            <header className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 id="cart-title" className="flex items-center gap-2 font-display text-2xl uppercase tracking-wide">
                <ShoppingBasket className="size-6 text-primary" aria-hidden="true" />
                Your basket <span className="text-muted-foreground">({count})</span>
              </h2>
              <button ref={closeRef} type="button" onClick={close} className="grid size-10 place-items-center rounded-full bg-secondary transition-colors hover:bg-secondary/70">
                <X className="size-5" aria-hidden="true" />
                <span className="sr-only">Close basket</span>
              </button>
            </header>

            <div className="flex-1 overflow-y-auto overscroll-contain">
              {lines.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-5 py-14 text-center text-muted-foreground">
                  <ShoppingBasket className="size-12" aria-hidden="true" />
                  <p>Your basket is empty. Something hot is waiting.</p>
                  <button type="button" onClick={close} className="mt-2 rounded-full border border-border px-5 py-2 text-sm font-semibold text-foreground hover:border-primary">
                    Browse the menu
                  </button>
                </div>
              ) : (
                <ul className="flex flex-col gap-3 px-5 py-4">
                  <AnimatePresence initial={false}>
                    {lines.map(({ key, item, qty, options, unit }) => (
                      <motion.li
                        key={key}
                        layout
                        initial={{ opacity: 0, x: 40, scale: 0.95 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -40, height: 0, marginTop: -12 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="flex items-center gap-3 rounded-2xl bg-secondary/60 p-2.5"
                      >
                        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-secondary">
                          <FoodImage src={item.image} alt="" category={item.category} name={item.name} sizes="64px" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-semibold leading-tight">{item.name}</p>
                          {options.length > 0 && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{options.map((o) => o.name).join(" · ")}</p>}
                          <p className="mt-0.5 text-sm text-gold">{formatPrice(unit * qty)}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <motion.button type="button" whileTap={{ scale: 0.8 }} onClick={() => setQty(key, qty - 1)} className="grid size-8 place-items-center rounded-full bg-background">
                            {qty === 1 ? <Trash2 className="size-4" aria-hidden="true" /> : <Minus className="size-4" aria-hidden="true" />}
                            <span className="sr-only">{qty === 1 ? `Remove ${item.name}` : `Remove one ${item.name}`}</span>
                          </motion.button>
                          <motion.span key={qty} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="w-5 text-center font-semibold tabular-nums">
                            {qty}
                          </motion.span>
                          <motion.button type="button" whileTap={{ scale: 0.8 }} onClick={() => setQty(key, qty + 1)} className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
                            <Plus className="size-4" aria-hidden="true" />
                            <span className="sr-only">Add one {item.name}</span>
                          </motion.button>
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}

              {addOns.length > 0 && (
                <section aria-labelledby="addons-title" className="border-t border-border px-5 pt-4 pb-6">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 id="addons-title" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-gold">
                      <Sparkles className="size-4" aria-hidden="true" />
                      {lines.length ? 'Goes well with your order' : 'Popular add-ons'}
                    </h3>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => slide(-1)}
                        disabled={!canPrev}
                        className="grid size-8 place-items-center rounded-full border border-border bg-background transition-colors hover:border-primary disabled:opacity-30"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                        <span className="sr-only">Previous add-ons</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => slide(1)}
                        disabled={!canNext}
                        className="grid size-8 place-items-center rounded-full border border-border bg-background transition-colors hover:border-primary disabled:opacity-30"
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                        <span className="sr-only">Next add-ons</span>
                      </button>
                    </div>
                  </div>
                  <div ref={rail} onScroll={updateArrows} className="-mx-5 snap-x snap-mandatory scroll-px-5 overflow-x-auto scroll-smooth px-5 [scrollbar-width:none]">
                    <ul className="flex w-max gap-3">
                      {addOns.map((r) => (
                        <li key={r.id} className="w-36 shrink-0 snap-start">
                          <div className="group relative overflow-hidden rounded-2xl border border-border bg-secondary/50">
                            <div className="relative aspect-[4/3] overflow-hidden">
                              <FoodImage src={r.image} alt={r.name} category={r.category} name={r.name} sizes="144px" />
                              <span className="absolute top-1.5 left-1.5 z-10 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider backdrop-blur">
                                {GROUP_LABEL[r.group]}
                              </span>
                            </div>
                            <div className="p-2">
                              <p className="line-clamp-2 min-h-8 text-xs font-semibold leading-tight">{r.name}</p>
                              <div className="mt-1.5 flex items-center justify-between">
                                <span className="text-sm text-gold">{formatPrice(r.price)}</span>
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.8 }}
                                  onClick={() => add(r)}
                                  className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"
                                >
                                  <Plus className="size-4" aria-hidden="true" />
                                  <span className="sr-only">Add {r.name}</span>
                                </motion.button>
                              </div>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}
            </div>

            <footer className="border-t border-border px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <AnimatedPrice value={total} className="font-display text-3xl" />
              </div>
              <p className="mb-4 text-xs text-muted-foreground">Delivery fee and minimum order are confirmed at checkout.</p>
              {lines.length === 0 ? (
                <button type="button" disabled className="w-full rounded-full bg-primary py-4 font-semibold uppercase tracking-wide text-primary-foreground opacity-40">
                  Checkout · {formatPrice(total)}
                </button>
              ) : (
                <Link
                  href="/checkout"
                  onClick={close}
                  className="block w-full rounded-full bg-primary py-4 text-center font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-[0.97]"
                >
                  Checkout · {formatPrice(total)}
                </Link>
              )}
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
