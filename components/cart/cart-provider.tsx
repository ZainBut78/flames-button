'use client'

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { lineKey, unitPrice, type ChosenOption, type MenuItem, type Recommendation } from '@/lib/menu'
import { OptionsDialog } from './options-dialog'

/** A basket line: a dish, how many, and the options chosen for it. */
type StoredLine = { key: string; item: MenuItem; qty: number; options: ChosenOption[] }
export type Line = StoredLine & { unit: number }
type Flyer = { id: number; src: string; x: number; y: number; dx: number; dy: number; spin: number }
type Pop = { id: number; x: number; y: number }

type CartContextValue = {
  lines: Line[]
  count: number
  total: number
  bump: number
  isOpen: boolean
  recommendations: Recommendation[]
  cartIconRef: RefObject<HTMLButtonElement | null>
  /** Add a dish. If it has options the customer must choose, the options dialog opens first. */
  add: (item: MenuItem, source?: HTMLElement | null, options?: ChosenOption[]) => void
  setQty: (key: string, qty: number) => void
  clear: () => void
  open: () => void
  close: () => void
}

const CartContext = createContext<CartContextValue | null>(null)

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside CartProvider')
  return ctx
}

const FLYER_W = 112
const FLYER_H = 84
const STORAGE_KEY = 'fb-cart-v2'
const OLD_STORAGE_KEY = 'fb-cart-v1'

export function CartProvider({ children, recommendations = [] }: { children: React.ReactNode; recommendations?: Recommendation[] }) {
  const [raw, setRaw] = useState<StoredLine[]>([])
  const [flyers, setFlyers] = useState<Flyer[]>([])
  const [pops, setPops] = useState<Pop[]>([])
  const [pending, setPending] = useState<{ item: MenuItem; source: HTMLElement | null } | null>(null)
  const [bump, setBump] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const cartIconRef = useRef<HTMLButtonElement>(null)
  const loaded = useRef(false)
  const reduceMotion = useReducedMotion()

  // Remember the basket between visits (per browser). Prices are always re-checked by the server at checkout.
  useEffect(() => {
    try {
      const v2 = localStorage.getItem(STORAGE_KEY)
      const saved = v2
        ? (JSON.parse(v2) as StoredLine[])
        : (JSON.parse(localStorage.getItem(OLD_STORAGE_KEY) ?? '[]') as { item: MenuItem; qty: number }[]).map((l) => ({ key: lineKey(l.item.id, []), item: l.item, qty: l.qty, options: [] }))
      if (Array.isArray(saved) && saved.every((l) => l?.item?.id && Number.isInteger(l.qty) && Array.isArray(l.options ?? []))) {
        setRaw(saved.map((l) => ({ ...l, options: l.options ?? [], key: l.key ?? lineKey(l.item.id, l.options ?? []) })))
      }
    } catch {}
    loaded.current = true
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(raw))
    } catch {}
  }, [raw])

  const landed = useCallback(() => {
    setBump((b) => b + 1)
    const icon = cartIconRef.current?.getBoundingClientRect()
    if (icon) setPops((p) => [...p, { id: performance.now() + Math.random(), x: icon.left + icon.width / 2, y: icon.top + icon.height }])
  }, [])

  const addLine = useCallback(
    (item: MenuItem, source: HTMLElement | null | undefined, options: ChosenOption[]) => {
      const key = lineKey(item.id, options)
      setRaw((prev) => {
        const existing = prev.find((l) => l.key === key)
        if (existing) return prev.map((l) => (l.key === key ? { ...l, qty: Math.min(l.qty + 1, 50) } : l))
        return [...prev, { key, item, qty: 1, options }]
      })

      const target = cartIconRef.current
      if (!source || !target || reduceMotion || !item.image || target.getBoundingClientRect().width === 0) {
        landed()
        return
      }
      const from = source.getBoundingClientRect()
      if (from.width === 0) return landed()
      const to = target.getBoundingClientRect()
      const x = from.left + from.width / 2 - FLYER_W / 2
      const y = from.top + from.height / 2 - FLYER_H / 2
      setFlyers((f) => [
        ...f,
        {
          id: performance.now() + Math.random(),
          src: item.image!,
          x,
          y,
          dx: to.left + to.width / 2 - FLYER_W / 2 - x,
          dy: to.top + to.height / 2 - FLYER_H / 2 - y,
          spin: Math.random() > 0.5 ? 1 : -1,
        },
      ])
    },
    [reduceMotion, landed],
  )

  const add = useCallback(
    (item: MenuItem, source?: HTMLElement | null, options?: ChosenOption[]) => {
      if (!options && item.groups?.length) return setPending({ item, source: source ?? null })
      addLine(item, source, options ?? [])
    },
    [addLine],
  )

  const setQty = useCallback((key: string, qty: number) => {
    setRaw((prev) => (qty <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => (l.key === key ? { ...l, qty: Math.min(qty, 50) } : l))))
  }, [])
  const clear = useCallback(() => setRaw([]), [])

  const value = useMemo<CartContextValue>(() => {
    const lines: Line[] = raw.map((l) => ({ ...l, unit: unitPrice(l.item.price, l.options) }))
    const count = lines.reduce((s, l) => s + l.qty, 0)
    const total = lines.reduce((s, l) => s + l.qty * l.unit, 0)
    return { lines, count, total, bump, isOpen, recommendations, cartIconRef, add, setQty, clear, open: () => setIsOpen(true), close: () => setIsOpen(false) }
  }, [raw, bump, isOpen, recommendations, add, setQty, clear])

  return (
    <CartContext.Provider value={value}>
      {children}
      <AnimatePresence>
        {pending && (
          <OptionsDialog
            key={pending.item.id}
            item={pending.item}
            onClose={() => setPending(null)}
            onConfirm={(options) => {
              const { item, source } = pending
              setPending(null)
              addLine(item, source, options)
            }}
          />
        )}
      </AnimatePresence>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70]">
        <AnimatePresence>
          {flyers.map((f) => {
            // Like scrunching up a sheet of paper and tossing it in the bin:
            // lift → crumple (corners fold in, squash, creases appear) → ball → arc → basket.
            const peak = Math.min(-170, f.dy * 0.5 - 200)
            const times = [0, 0.12, 0.26, 0.38, 0.7, 1]
            return (
              <motion.div
                key={f.id}
                className="absolute overflow-hidden border-2 border-gold/70 bg-card shadow-[0_18px_36px_-10px_rgba(0,0,0,0.85),0_0_26px_rgba(255,106,43,0.45)]"
                style={{ left: f.x, top: f.y, width: FLYER_W, height: FLYER_H, borderRadius: 16 }}
                initial={false}
                animate={{
                  x: [0, 0, f.dx * 0.02, f.dx * 0.06, f.dx * 0.62, f.dx],
                  y: [0, -26, -34, -40, peak, f.dy],
                  scaleX: [1, 1.06, 0.62, 0.5, 0.42, 0.16],
                  scaleY: [1, 1.06, 0.78, 0.66, 0.56, 0.16],
                  skewX: [0, 0, 9, -5, 0, 0],
                  rotate: [0, f.spin * -4, f.spin * 16, f.spin * 34, f.spin * 300, f.spin * 520],
                  borderRadius: ['16px', '18px', '34%', '50%', '50%', '50%'],
                  opacity: [1, 1, 1, 1, 1, 0.85],
                }}
                transition={{ duration: 1.25, times, ease: ['easeOut', 'easeInOut', 'easeOut', [0.2, 0.7, 0.4, 1], [0.55, 0, 0.85, 0.35]] }}
                onAnimationComplete={() => {
                  setFlyers((all) => all.filter((x) => x.id !== f.id))
                  landed()
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.src} alt="" className="size-full object-cover" draggable={false} />
                {/* paper creases fading in as it crumples */}
                <motion.span aria-hidden="true" className="paper-creases absolute inset-0" initial={false} animate={{ opacity: [0, 0, 0.75, 0.95, 0.95, 0.95] }} transition={{ duration: 1.25, times }} />
              </motion.div>
            )
          })}
          {pops.map((p) => (
            <motion.span
              key={p.id}
              className="absolute -translate-x-1/2 font-display text-xl text-gold drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
              style={{ left: p.x, top: p.y }}
              initial={{ y: 0, opacity: 0, scale: 0.6 }}
              animate={{ y: 26, opacity: [0, 1, 0], scale: [0.6, 1.2, 1] }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              onAnimationComplete={() => setPops((all) => all.filter((x) => x.id !== p.id))}
            >
              +1
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </CartContext.Provider>
  )
}
