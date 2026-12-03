'use client'

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronDown, LayoutGrid, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { MenuCategoryView } from '@/lib/menu'
import { categoryIcon } from './food-image'

/** The "Categories" button in the sticky menu bar. */
export function CategoryButton({ count, open, onClick }: { count: number; open: boolean; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={open}
      whileTap={{ scale: 0.96 }}
      className="group flex shrink-0 items-center gap-2 rounded-full bg-primary py-2 pr-3 pl-4 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30"
    >
      <LayoutGrid className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden="true" />
      <span>Categories</span>
      <span className="rounded-full bg-black/25 px-1.5 text-xs tabular-nums">{count}</span>
      <ChevronDown className="size-4 -rotate-90 opacity-80" aria-hidden="true" />
    </motion.button>
  )
}

/**
 * Left slide-in menu with every category. Springs in from the left, the entries
 * cascade in one after another, and picking one closes it and jumps there instantly.
 * It lives outside the content, so it never takes any width from the menu.
 */
export function CategoryDrawer({
  categories,
  active,
  open,
  onClose,
  onPick,
}: {
  categories: MenuCategoryView[]
  active: string
  open: boolean
  onClose: () => void
  onPick: (slug: string) => void
}) {
  const reduce = useReducedMotion()
  const closeRef = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)

  // Lock page scroll while open (released the moment it starts closing), close on Escape.
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // bring the active category into view inside the drawer's own list
    requestAnimationFrame(() => list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'center' }))
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  const total = categories.reduce((s, c) => s + c.items.length, 0)

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[55]">
          <motion.div
            className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="All categories"
            className="absolute inset-y-0 left-0 flex w-[min(22rem,88vw)] flex-col border-r border-border bg-card shadow-[30px_0_60px_-20px_rgba(0,0,0,0.85)]"
            initial={reduce ? { opacity: 0 } : { x: '-104%' }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: '-104%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34, mass: 0.9 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.5, right: 0 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -90 || info.velocity.x < -500) onClose()
            }}
          >
            <header className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="font-display text-2xl uppercase tracking-wide">Categories</h2>
                <p className="text-xs text-muted-foreground">
                  {categories.length} categories · {total} dishes
                </p>
              </div>
              <button ref={closeRef} type="button" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-secondary transition-colors hover:bg-secondary/70">
                <X className="size-5" aria-hidden="true" />
                <span className="sr-only">Close categories</span>
              </button>
            </header>

            <ul ref={list} className="flex-1 space-y-1 overflow-y-auto overscroll-contain p-3 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
              {categories.map((c, i) => {
                const isActive = active === c.slug
                const Icon = categoryIcon(c.slug)
                return (
                  <motion.li
                    key={c.slug}
                    initial={reduce ? false : { opacity: 0, x: -24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.08 + i * 0.022, type: 'spring', stiffness: 420, damping: 32 }}
                  >
                    <button
                      type="button"
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onPick(c.slug)}
                      className={`group flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left text-[15px] font-semibold transition-colors ${
                        isActive ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/30' : 'text-foreground/80 hover:bg-secondary hover:text-foreground'
                      }`}
                    >
                      <span className={`grid size-9 shrink-0 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110 ${isActive ? 'bg-black/20' : 'bg-secondary text-gold'}`}>
                        <Icon className="size-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">{c.name}</span>
                      <span className={`text-xs tabular-nums ${isActive ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{c.items.length}</span>
                    </button>
                  </motion.li>
                )
              })}
            </ul>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
