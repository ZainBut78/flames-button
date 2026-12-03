'use client'

import { motion, useReducedMotion } from 'motion/react'
import { ShoppingBasket } from 'lucide-react'
import { AccountMenu } from './account-menu'
import { useCart } from './cart/cart-provider'
import { SearchBar, SearchButton } from './search/search'

export function SiteHeader() {
  const { count, bump, open, cartIconRef } = useCart()
  const reduceMotion = useReducedMotion()

  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3">
        <a href="/" className="flex shrink-0 flex-col leading-none" aria-label="Flames Burton home">
          <span className="font-display text-xl tracking-wide text-primary sm:text-2xl">FLAMES BURTON</span>
          <span className="hidden text-[10px] font-semibold uppercase tracking-[0.3em] text-gold min-[420px]:block">Burgers · Pizza · Kebabs</span>
        </a>

        <nav aria-label="Main" className="ml-4 hidden items-center gap-6 text-sm font-medium xl:flex">
          <a href="/#menu" className="transition-colors hover:text-primary">Menu</a>
          <a href="/#favourites" className="transition-colors hover:text-primary">Favourites</a>
          <a href="/about" className="transition-colors hover:text-primary">About</a>
          <a href="/reviews" className="transition-colors hover:text-primary">Reviews</a>
        </nav>

        {/* Instant search: inline on tablets/desktops */}
        <div className="mx-auto hidden w-full max-w-xl flex-1 md:block">
          <SearchBar />
        </div>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <div className="md:hidden">
            <SearchButton />
          </div>
          <AccountMenu />
          <button
            ref={cartIconRef}
            type="button"
            onClick={open}
            className="relative grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 sm:size-11"
          >
            {/* The basket catches each thrown item: a squash + wobble on every landing. */}
            <motion.span
              key={bump}
              className="grid place-items-center"
              initial={false}
              animate={reduceMotion || bump === 0 ? undefined : { rotate: [0, -18, 14, -8, 4, 0], scaleY: [1, 0.78, 1.12, 0.95, 1], scaleX: [1, 1.2, 0.92, 1.04, 1] }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            >
              <ShoppingBasket className="size-5" aria-hidden="true" />
            </motion.span>
            <span className="sr-only">Open basket, {count} items</span>
            {count > 0 && (
              <motion.span
                key={`c${bump}`}
                aria-hidden="true"
                initial={{ scale: 0.4 }}
                animate={{ scale: [1.6, 0.85, 1.1, 1] }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-xs font-bold text-background tabular-nums"
              >
                {count}
              </motion.span>
            )}
          </button>
        </div>
      </div>
    </header>
  )
}
