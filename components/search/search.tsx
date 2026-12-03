'use client'

import { AnimatePresence, motion } from 'motion/react'
import { CornerDownLeft, Plus, Search as SearchIcon, Star, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { jumpToItem } from '@/lib/jump'
import { formatPrice, MOST_ORDERED, type MenuItem } from '@/lib/menu'
import { buildIndex, highlightParts, search } from '@/lib/search'
import { useCart } from '../cart/cart-provider'
import { FoodImage } from '../menu/food-image'
import { useMenuData } from '../menu/menu-data'
import { useReviews } from '../reviews/review-provider'

const POPULAR = ['Pizza', 'Burger', 'Kebab', 'Wings', 'Fries', 'Wrap', 'Dips', 'Drinks']

/** Search state + results for the whole menu (index built once, search runs on every keystroke). */
function useMenuSearch(query: string) {
  const categories = useMenuData()
  const index = useMemo(() => buildIndex(categories.flatMap((c) => c.items.map((item) => ({ item, category: c.name })))), [categories])
  const catName = useMemo(() => new Map(categories.map((c) => [c.slug, c.name])), [categories])
  const found = useMemo(() => search(index, query, 8), [index, query])
  const mostOrdered = useMemo(() => {
    const all = categories.flatMap((c) => c.items)
    return MOST_ORDERED.map((s) => all.find((i) => i.slug === s)).filter((i): i is MenuItem => !!i)
  }, [categories])
  return { ...found, catName, mostOrdered }
}

function Results({
  query,
  active,
  setActive,
  onPick,
  onSuggest,
  idPrefix,
}: {
  query: string
  active: number
  setActive: (i: number) => void
  onPick: (item: MenuItem) => void
  onSuggest: (q: string) => void
  idPrefix: string
}) {
  const { add } = useCart()
  const { ratingFor } = useReviews()
  const { results, total, catName, mostOrdered } = useMenuSearch(query)
  const typing = query.trim().length > 0
  const rows = typing ? results : mostOrdered

  return (
    <div>
      {!typing && (
        <div className="px-3 pt-3 pb-2">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Popular searches</p>
          <div className="flex flex-wrap gap-1.5">
            {POPULAR.map((p) => (
              <button key={p} type="button" onClick={() => onSuggest(p)} className="rounded-full border border-border px-3 py-1 text-sm transition-colors hover:border-primary hover:text-primary">
                {p}
              </button>
            ))}
          </div>
        </div>
      )}

      {typing && rows.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="font-display text-xl uppercase">No dishes match “{query.trim()}”</p>
          <p className="mt-1 text-sm text-muted-foreground">Check the spelling, or try one of these:</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {POPULAR.slice(0, 5).map((p) => (
              <button key={p} type="button" onClick={() => onSuggest(p)} className="rounded-full border border-border px-3 py-1 text-sm hover:border-primary hover:text-primary">
                {p}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <p className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{typing ? `${total} ${total === 1 ? 'dish' : 'dishes'}` : 'Most ordered'}</p>
          <ul role="listbox" aria-label="Search results" className="px-2 pb-2">
            {rows.map((item, i) => {
              const r = ratingFor(item)
              return (
                <li key={item.id} id={`${idPrefix}-${i}`} role="option" aria-selected={i === active}>
                  <div onMouseEnter={() => setActive(i)} className={`flex items-center gap-3 rounded-2xl p-2 transition-colors ${i === active ? 'bg-secondary' : ''}`}>
                    <button type="button" onClick={() => onPick(item)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span data-thumb className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-secondary">
                        <FoodImage src={item.image} alt="" category={item.category} name={item.name} sizes="56px" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">
                          {highlightParts(item.name, query).map((p, k) =>
                            p.match ? (
                              <mark key={k} className="bg-transparent font-bold text-gold">
                                {p.text}
                              </mark>
                            ) : (
                              <span key={k}>{p.text}</span>
                            ),
                          )}
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="truncate">{catName.get(item.category) ?? ''}</span>
                          {r && r.count > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-foreground/80">
                              <Star className="size-3 text-gold" fill="currentColor" aria-hidden="true" />
                              {r.avg.toFixed(1)}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    <span className="shrink-0 font-display text-base text-gold">{formatPrice(item.price)}</span>
                    <motion.button
                      type="button"
                      disabled={!item.isAvailable}
                      whileTap={{ scale: 0.8 }}
                      onClick={(e) => add(item, e.currentTarget.closest('li')?.querySelector<HTMLElement>('[data-thumb]'))}
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 disabled:opacity-40"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span className="sr-only">{item.isAvailable ? `Add ${item.name} to basket` : `${item.name} is sold out`}</span>
                    </motion.button>
                  </div>
                </li>
              )
            })}
          </ul>
          {typing && total > rows.length && <p className="px-4 pb-3 text-xs text-muted-foreground">+{total - rows.length} more — keep typing to narrow it down.</p>}
        </>
      )}
    </div>
  )
}

/** Input + live results. `bar` is the dropdown in the header; `overlay` is the full-screen mobile version. */
function SearchCore({ variant, onDone }: { variant: 'bar' | 'overlay'; onDone?: () => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(variant === 'overlay')
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const idPrefix = `sr-${variant}`

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    if (variant === 'overlay') input.current?.focus()
  }, [variant])

  // "/" focuses the search from anywhere; click outside closes the dropdown.
  useEffect(() => {
    if (variant !== 'bar') return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && t && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [variant])

  const pick = useCallback(
    (item: MenuItem) => {
      setOpen(false)
      setQ('')
      input.current?.blur()
      onDone?.()
      // let an overlay finish closing (it locks page scroll) before we jump
      window.setTimeout(() => jumpToItem(item.slug), variant === 'overlay' ? 80 : 0)
    },
    [onDone, variant],
  )

  const { results, mostOrdered } = useMenuSearch(q)
  const rows = q.trim() ? results : mostOrdered

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => (rows.length ? (a + 1) % rows.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (rows.length ? (a - 1 + rows.length) % rows.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = rows[active] ?? rows[0]
      if (item) pick(item)
    } else if (e.key === 'Escape') {
      if (q) setQ('')
      else {
        setOpen(false)
        input.current?.blur()
        onDone?.()
      }
    }
  }

  const field = (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${idPrefix}-list`}
        aria-activedescendant={open && rows.length ? `${idPrefix}-${active}` : undefined}
        aria-label="Search the menu"
        placeholder="Search pizza, burger, kebab…"
        className="h-11 w-full rounded-full border border-border bg-secondary/70 pr-20 pl-12 text-sm outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground focus:border-primary focus:bg-background focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)] [&::-webkit-search-cancel-button]:hidden"
      />
      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1.5">
        {q ? (
          <button
            type="button"
            onClick={() => {
              setQ('')
              input.current?.focus()
            }}
            className="grid size-6 place-items-center rounded-full bg-foreground/15 hover:bg-foreground/25"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Clear search</span>
          </button>
        ) : variant === 'bar' ? (
          <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground lg:block">/</kbd>
        ) : null}
      </div>
    </div>
  )

  if (variant === 'overlay') {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 p-3">
          <div className="flex-1">{field}</div>
          <button type="button" onClick={onDone} className="px-2 py-2 text-sm font-semibold text-primary">
            Cancel
          </button>
        </div>
        <div id={`${idPrefix}-list`} className="flex-1 overflow-y-auto overscroll-contain">
          <Results query={q} active={active} setActive={setActive} onPick={pick} onSuggest={setQ} idPrefix={idPrefix} />
        </div>
      </div>
    )
  }

  return (
    <div ref={box} className="relative w-full">
      {field}
      <AnimatePresence>
        {open && (
          <motion.div
            id={`${idPrefix}-list`}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="absolute top-full right-0 left-0 z-50 mt-2 max-h-[min(34rem,calc(100dvh-6rem))] overflow-y-auto overscroll-contain rounded-3xl border border-border bg-card shadow-[0_30px_60px_-15px_rgba(0,0,0,0.9)]"
          >
            <Results query={q} active={active} setActive={setActive} onPick={pick} onSuggest={(s) => { setQ(s); input.current?.focus() }} idPrefix={idPrefix} />
            <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
              <span className="hidden sm:inline">↑ ↓ to move</span>
              <span className="flex items-center gap-1">
                <CornerDownLeft className="size-3" aria-hidden="true" /> Enter to jump to the dish
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Desktop / tablet: inline search in the header. */
export function SearchBar() {
  return <SearchCore variant="bar" />
}

/** Phone: a search icon that opens a full-screen search. */
export function SearchButton() {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary transition-colors hover:bg-secondary/70">
        <SearchIcon className="size-5" aria-hidden="true" />
        <span className="sr-only">Search the menu</span>
      </button>
      {/* Portal to <body>: the header has backdrop-blur, which would trap a position:fixed overlay inside the 64px header. */}
      {mounted &&
        createPortal(
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search the menu"
            className="fixed inset-0 z-[60] bg-background"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.18 }}
          >
            <SearchCore variant="overlay" onDone={() => setOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}
    </>
  )
}
