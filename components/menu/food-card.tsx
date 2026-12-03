'use client'

import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import { Plus } from 'lucide-react'
import { useRef } from 'react'
import { formatPrice, isGrilled, type MenuItem } from '@/lib/menu'
import { useCart } from '../cart/cart-provider'
import { RatingButton } from '../reviews/review-provider'
import { FoodImage } from './food-image'

/** Thin wisps of grill smoke curling up inside the photo (CSS only; plays while on screen or hovered). */
function Smoke() {
  return (
    <div aria-hidden="true" className="smoke pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <span />
      <span />
      <span />
      <span />
      <span />
    </div>
  )
}

export function FoodCard({ item, index }: { item: MenuItem; index: number }) {
  const { add } = useCart()
  const imgRef = useRef<HTMLImageElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()

  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const rotateX = useSpring(rx, { stiffness: 200, damping: 18 })
  const rotateY = useSpring(ry, { stiffness: 200, damping: 18 })

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduceMotion || e.pointerType !== 'mouse') return
    const rect = e.currentTarget.getBoundingClientRect()
    ry.set(((e.clientX - rect.left) / rect.width - 0.5) * 12)
    rx.set(-((e.clientY - rect.top) / rect.height - 0.5) * 12)
  }
  const reset = () => {
    rx.set(0)
    ry.set(0)
  }
  const soldOut = !item.isAvailable

  return (
    // Fade-up on scroll is pure CSS (.reveal), so cards are visible in the server HTML
    // before any JavaScript loads — nothing is hidden waiting for hydration.
    <article id={`item-${item.slug}`} data-card className="reveal scroll-mt-32 rounded-3xl" style={{ perspective: 900, animationDelay: `${(index % 4) * 40}ms` }}>
      <motion.div
        onPointerMove={onPointerMove}
        onPointerLeave={reset}
        onPointerUp={reset}
        onPointerCancel={reset}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="group relative flex h-full flex-col rounded-3xl border border-border bg-card p-2.5 text-card-foreground transition-colors duration-300 hover:border-primary/50 md:p-3"
      >
        {/* glow that blooms under the photo as it lifts out of the card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-6 h-1/2 rounded-full bg-glow/0 blur-2xl transition-colors duration-500 group-hover:bg-glow/35"
        />
        <div
          ref={frameRef}
          className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-secondary shadow-none transition-[translate,scale,box-shadow] duration-500 ease-[cubic-bezier(.2,.9,.25,1.25)] group-hover:-translate-y-5 group-hover:scale-[1.08] group-hover:shadow-[0_30px_45px_-15px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,106,43,0.45)]"
          style={{ transform: 'translateZ(40px)' }}
        >
          <FoodImage
            src={item.image}
            alt={item.name}
            category={item.category}
            name={item.name}
            imgRef={imgRef}
            sizes="(min-width: 1024px) 270px, (min-width: 640px) 33vw, 50vw"
          />
          {isGrilled(item) && !soldOut && <Smoke />}
          {item.tag && (
            <span className="absolute top-2 left-2 z-20 rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-primary-foreground shadow-lg">
              {item.tag}
            </span>
          )}
          {soldOut && (
            <div className="absolute inset-0 z-20 grid place-items-center bg-background/70 backdrop-blur-[2px]">
              <span className="rounded-full border border-foreground/30 px-3 py-1 text-xs font-bold uppercase tracking-widest">Sold out</span>
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-1 flex-col px-1" style={{ transform: 'translateZ(16px)' }}>
          <h3 className="font-display text-base uppercase leading-tight tracking-wide text-balance md:text-lg">{item.name}</h3>
          <RatingButton item={item} className="mt-1.5 self-start" />
          {item.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground md:text-sm">{item.description}</p>}
          <div className="mt-auto flex items-center justify-between pt-3">
            <span className="font-display text-lg text-gold md:text-xl">{formatPrice(item.price)}</span>
            <motion.button
              type="button"
              disabled={soldOut}
              whileTap={soldOut ? undefined : { scale: 0.78 }}
              whileHover={soldOut ? undefined : { scale: 1.1, rotate: 90 }}
              transition={{ type: 'spring', stiffness: 600, damping: 15 }}
              onClick={() => {
                navigator.vibrate?.(12)
                add(item, imgRef.current ?? frameRef.current)
              }}
              className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              <Plus className="size-5" aria-hidden="true" />
              <span className="sr-only">Add {item.name} to cart</span>
            </motion.button>
          </div>
        </div>
      </motion.div>
    </article>
  )
}
