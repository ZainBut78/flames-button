'use client'

import { motion } from 'motion/react'
import { Check, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { formatPrice, unitPrice, type ChosenOption, type MenuItem } from '@/lib/menu'
import { FoodImage } from '../menu/food-image'

/** "Customise your order": pick spice level, extras, meal upgrades… before a dish goes in the basket. */
export function OptionsDialog({ item, onClose, onConfirm }: { item: MenuItem; onClose: () => void; onConfirm: (options: ChosenOption[]) => void }) {
  const groups = item.groups ?? []
  const [picked, setPicked] = useState<Record<number, number[]>>({})
  const [attempted, setAttempted] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  const chosen = useMemo<ChosenOption[]>(
    () => groups.flatMap((g) => (picked[g.id] ?? []).map((id) => g.choices.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c).map((c) => ({ id: c.id, group: g.name, name: c.name, deltaPence: c.deltaPence }))),
    [groups, picked],
  )
  const missing = groups.filter((g) => (picked[g.id]?.length ?? 0) < g.min)
  const total = unitPrice(item.price, chosen)

  const toggle = (gid: number, id: number, max: number) =>
    setPicked((p) => {
      const cur = p[gid] ?? []
      if (cur.includes(id)) return { ...p, [gid]: cur.filter((x) => x !== id) }
      if (max === 1) return { ...p, [gid]: [id] }
      if (cur.length >= max) return p
      return { ...p, [gid]: [...cur, id] }
    })

  const submit = () => {
    if (missing.length) return setAttempted(true)
    onConfirm(chosen)
  }

  return (
    <div className="fixed inset-0 z-[65] grid place-items-end sm:place-items-center sm:p-4">
      <motion.div className="absolute inset-0 bg-black/75 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        className="relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-2xl sm:rounded-3xl"
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 30 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      >
        <div className="relative h-32 shrink-0 overflow-hidden">
          <FoodImage src={item.image} alt="" category={item.category} name={item.name} sizes="512px" />
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
          <button type="button" onClick={onClose} className="absolute top-3 right-3 z-10 grid size-9 place-items-center rounded-full bg-black/60 backdrop-blur hover:bg-black/80">
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
          <h2 id="options-title" className="absolute right-14 bottom-2 left-5 z-10 font-display text-2xl uppercase leading-tight">
            {item.name}
          </h2>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          {groups.map((g) => {
            const count = picked[g.id]?.length ?? 0
            const bad = attempted && count < g.min
            return (
              <fieldset key={g.id}>
                <legend className="flex w-full items-baseline justify-between gap-3">
                  <span className="font-display text-xl uppercase">{g.name}</span>
                  <span className={`text-xs font-semibold uppercase tracking-wide ${bad ? 'text-primary' : 'text-muted-foreground'}`}>
                    {g.min > 0 ? (g.max === 1 ? 'Choose 1 · required' : `Choose ${g.min}${g.max > g.min ? `–${g.max}` : ''} · required`) : g.max === 1 ? 'Optional' : `Optional · up to ${g.max}`}
                  </span>
                </legend>
                <ul className="mt-2 space-y-1.5">
                  {g.choices.map((c) => {
                    const on = picked[g.id]?.includes(c.id) ?? false
                    const full = !on && g.max > 1 && count >= g.max
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          role={g.max === 1 ? 'radio' : 'checkbox'}
                          aria-checked={on}
                          disabled={full}
                          onClick={() => toggle(g.id, c.id, g.max)}
                          className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors ${on ? 'border-primary bg-primary/10' : 'border-border bg-secondary/40 hover:border-foreground/30'} ${full ? 'opacity-40' : ''}`}
                        >
                          <span className={`grid size-5 shrink-0 place-items-center border-2 ${g.max === 1 ? 'rounded-full' : 'rounded-md'} ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/30'}`}>{on && <Check className="size-3.5" aria-hidden="true" />}</span>
                          <span className="flex-1 font-semibold">{c.name}</span>
                          {c.deltaPence > 0 && <span className="text-sm text-gold">+{formatPrice(c.deltaPence)}</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {bad && <p className="mt-1.5 text-sm text-primary">Please choose {g.min === 1 ? 'one' : g.min} to continue.</p>}
              </fieldset>
            )
          })}
        </div>

        <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <motion.button type="button" whileTap={{ scale: 0.98 }} onClick={submit} className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30">
            <Plus className="size-5" aria-hidden="true" />
            Add to basket · {formatPrice(total)}
          </motion.button>
        </div>
      </motion.div>
    </div>
  )
}
