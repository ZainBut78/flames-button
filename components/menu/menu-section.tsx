'use client'

import { motion } from 'motion/react'
import { Fragment, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import { jumpToCategory } from '@/lib/jump'
import { CategoryButton, CategoryDrawer } from './category-nav'
import { FavouritesRing } from './favourites-ring'
import { FoodCard } from './food-card'
import { useMenuData } from './menu-data'

/** The 3D favourites ring goes after this many categories. */
const RING_AFTER = 2

export function MenuSection({ favourites }: { favourites: ComponentProps<typeof FavouritesRing> }) {
  const categories = useMenuData()
  const [active, setActive] = useState(categories[0]?.slug ?? '')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const chips = useRef(new Map<string, HTMLButtonElement>())
  const total = categories.reduce((s, c) => s + c.items.length, 0)

  // Scroll-spy: the active category is the last one whose heading has scrolled up past the sticky bar
  // (so it stays correct even while the favourites ring or a long category is on screen).
  useEffect(() => {
    const sections = categories.map((c) => document.getElementById(`cat-${c.slug}`)).filter((el): el is HTMLElement => !!el)
    let raf = 0
    const update = () => {
      raf = 0
      let current = sections[0]?.dataset.cat ?? ''
      for (const el of sections) {
        if (el.getBoundingClientRect().top <= 170) current = el.dataset.cat ?? current
        else break
      }
      setActive((prev) => (prev === current ? prev : current))
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    update()
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [categories])

  // Hot-food effects only run on cards that are actually on screen (one shared observer).
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) e.target.toggleAttribute('data-inview', e.isIntersecting)
      },
      { rootMargin: '0px 0px -10% 0px' },
    )
    document.querySelectorAll('#menu [data-card]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [categories])

  // Keep the active chip in view inside the chip bar — never scrolls the page.
  useEffect(() => {
    const chip = chips.current.get(active)
    const bar = scroller.current
    if (!chip || !bar) return
    const c = chip.getBoundingClientRect()
    const b = bar.getBoundingClientRect()
    bar.scrollBy({ left: c.left - b.left - (b.width - c.width) / 2, behavior: 'smooth' })
  }, [active])

  // Instant jump (no slow smooth-scroll across the whole page) + a flash on the heading.
  const goTo = useCallback((slug: string) => {
    setActive(slug)
    jumpToCategory(slug)
  }, [])

  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const pickFromDrawer = useCallback(
    (slug: string) => {
      setDrawerOpen(false)
      // let the drawer release its page-scroll lock, then jump while it slides away
      window.setTimeout(() => goTo(slug), 50)
    },
    [goTo],
  )

  return (
    <section id="menu" className="scroll-mt-16 pt-16 pb-8 md:pt-24">
      <div className="mx-auto mb-6 flex max-w-7xl flex-col gap-2 px-4 md:mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">The menu</p>
        <h2 className="font-display text-5xl uppercase leading-none md:text-6xl">What are you craving?</h2>
        <p className="text-sm text-muted-foreground">
          {total} dishes across {categories.length} categories — search above, or open Categories to jump straight to one.
        </p>
      </div>

      {/* Sticky bar: the Categories button opens the full list; the chips are quick shortcuts */}
      <nav aria-label="Menu categories" className="sticky top-16 z-30 border-y border-border/60 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <CategoryButton count={categories.length} open={drawerOpen} onClick={() => setDrawerOpen(true)} />
          <span aria-hidden="true" className="h-6 w-px shrink-0 bg-border" />
          <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
            <div className="flex w-max gap-2">
              {categories.map((c) => {
                const isActive = active === c.slug
                return (
                  <button
                    key={c.slug}
                    ref={(el) => {
                      if (el) chips.current.set(c.slug, el)
                      else chips.current.delete(c.slug)
                    }}
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => goTo(c.slug)}
                    className={`relative rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${isActive ? 'text-primary-foreground' : 'text-foreground/70 hover:text-foreground'}`}
                  >
                    {isActive && <motion.span layoutId="chip-pill" className="absolute inset-0 rounded-full bg-primary" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
                    {!isActive && <span aria-hidden="true" className="absolute inset-0 rounded-full border border-border" />}
                    <span className="relative">{c.name}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </nav>

      {categories.map((c, i) => (
        <Fragment key={c.slug}>
          <div id={`cat-${c.slug}`} data-cat={c.slug} className="mx-auto max-w-7xl scroll-mt-32 px-4 pt-12 md:pt-16">
            <div className="mb-5 flex items-baseline justify-between gap-4 border-b border-border/60 pb-3">
              <h3 className="font-display text-3xl uppercase leading-none md:text-4xl">{c.name}</h3>
              <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{c.items.length} items</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4">
              {c.items.map((item, idx) => (
                <FoodCard key={item.id} item={item} index={idx} />
              ))}
            </div>
          </div>
          {/* Full-width, edge to edge — it never shares space with a sidebar */}
          {i === RING_AFTER - 1 && favourites.items.length > 0 && <FavouritesRing {...favourites} />}
        </Fragment>
      ))}

      {/* Outside the sticky bar on purpose: its backdrop-blur would trap a position:fixed drawer inside the bar */}
      <CategoryDrawer categories={categories} active={active} open={drawerOpen} onClose={closeDrawer} onPick={pickFromDrawer} />
    </section>
  )
}
