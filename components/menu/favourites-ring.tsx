'use client'

import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { Clock, Flame, Plus, Star, Truck } from 'lucide-react'
import Image from 'next/image'
import { useRef, useState } from 'react'
import { formatPrice, MOST_ORDERED, type MenuItem } from '@/lib/menu'
import { useCart } from '../cart/cart-provider'
import { useReviews } from '../reviews/review-provider'

gsap.registerPlugin(useGSAP)

const TILT = -20 // camera ~20° above the ring
const BASE_SPEED = 0.1 // radians per second (one lap ≈ 1 min); front cards travel left → right

/**
 * "Burton's favourites": food cards on a 3D ring seen from slightly above.
 * The ring turns by itself; hover slows it and lifts that dish out of its card;
 * drag to spin; click adds to the basket (with the throw animation).
 */
type Fact = { icon: 'star' | 'truck' | 'clock'; label: string }
const FACT_ICON = { star: Star, truck: Truck, clock: Clock }

export function FavouritesRing({ items, facts = [] }: { items: MenuItem[]; facts?: Fact[] }) {
  const root = useRef<HTMLElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const cards = useRef<(HTMLDivElement | null)[]>([])
  const imgs = useRef<(HTMLImageElement | null)[]>([])
  const [hovered, setHovered] = useState<number | null>(null)
  const motion = useRef({ angle: 0, speed: BASE_SPEED, radius: 420 })
  const dragDistance = useRef(0)
  const { add } = useCart()
  const { ratingFor } = useReviews()

  useGSAP(
    () => {
      const n = items.length
      const state = motion.current
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

      const measure = () => {
        const w = root.current?.clientWidth ?? 1200
        const cardW = w >= 768 ? 168 : 124
        // Big enough that neighbours just touch, but never wider than the stage.
        const fit = (n * (cardW + 14)) / (Math.PI * 2)
        state.radius = Math.max(150, Math.min(fit, w * 0.48, 600))
      }

      // Place every card on the ring. The camera tilt is applied in the maths
      // (back of the ring rises and recedes), and cards stay facing the camera
      // so the ring reads as a circle; depth drives brightness and stacking.
      const sinT = Math.sin((-TILT * Math.PI) / 180)
      const cosT = Math.cos((-TILT * Math.PI) / 180)
      const layout = () => {
        for (let i = 0; i < n; i++) {
          const el = cards.current[i]
          if (!el) continue
          const a = state.angle + (i / n) * Math.PI * 2
          const x = Math.sin(a) * state.radius
          const zr = Math.cos(a) * state.radius // depth on the ring plane
          const y = zr * sinT // seen from above: near cards sit lower, far cards higher
          const z = zr * cosT
          const depth = (zr / state.radius + 1) / 2 // 0 = back, 1 = front
          el.style.transform = `translate3d(${x}px, ${y}px, ${z}px)`
          el.style.zIndex = String(Math.round(depth * 100))
          el.style.filter = `brightness(${0.45 + depth * 0.6}) saturate(${0.7 + depth * 0.4})`
          el.style.opacity = String(0.55 + depth * 0.45)
        }
      }

      measure()
      layout()
      const onResize = () => {
        measure()
        layout()
      }
      window.addEventListener('resize', onResize)

      const tick = (_t: number, deltaMs: number) => {
        state.angle -= state.speed * (deltaMs / 1000)
        layout()
      }
      if (!reduce) gsap.ticker.add(tick)

      // Drag to spin, with momentum.
      let dragging = false
      let lastX = 0
      const down = (e: PointerEvent) => {
        dragging = true
        lastX = e.clientX
        dragDistance.current = 0
        gsap.killTweensOf(state)
      }
      const move = (e: PointerEvent) => {
        if (!dragging) return
        const dx = e.clientX - lastX
        lastX = e.clientX
        dragDistance.current += Math.abs(dx)
        state.angle -= dx * 0.006
        state.speed = gsap.utils.clamp(-3, 3, -dx * 0.35)
        if (reduce) layout()
      }
      const up = () => {
        if (!dragging) return
        dragging = false
        gsap.to(state, { speed: BASE_SPEED, duration: 1.8, ease: 'power2.out' })
      }
      const stage = ring.current?.parentElement
      stage?.addEventListener('pointerdown', down)
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)

      // Scroll gives the ring a little extra spin.
      let lastY = window.scrollY
      const onScroll = () => {
        const dy = window.scrollY - lastY
        lastY = window.scrollY
        if (!dragging && !reduce) state.speed = gsap.utils.clamp(-2, 2, BASE_SPEED + dy * 0.02)
        gsap.to(state, { speed: BASE_SPEED, duration: 1.2, ease: 'power2.out', overwrite: true })
      }
      window.addEventListener('scroll', onScroll, { passive: true })

      // Entrance: the ring rises and opens out.
      if (!reduce) gsap.from(ring.current, { y: 90, opacity: 0, scale: 0.85, duration: 1.4, ease: 'power3.out' })

      return () => {
        gsap.ticker.remove(tick)
        window.removeEventListener('resize', onResize)
        stage?.removeEventListener('pointerdown', down)
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('scroll', onScroll)
      }
    },
    { scope: root, dependencies: [items.length] },
  )

  // Hover gently brakes the ring so the dish is easy to read and click.
  const brake = (on: boolean) => gsap.to(motion.current, { speed: on ? BASE_SPEED * 0.12 : BASE_SPEED, duration: 0.8, ease: 'power2.out' })

  return (
    <section ref={root} id="favourites" aria-label="Burton's favourites" className="relative my-16 overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,#2a130b_0%,#0e0704_55%)] py-16 md:py-24">
      <div className="relative z-10 mx-auto max-w-6xl px-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">Most ordered in Burton</p>
        <h2 className="mt-2 font-display text-[clamp(2.6rem,8vw,6rem)] uppercase leading-[0.9]">
          Burton&apos;s <span className="text-primary">favourites</span>
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">The dishes people order most — spin the ring, hover a dish, tap to add it.</p>
        {facts.length > 0 && (
          <ul className="mt-5 flex flex-wrap justify-center gap-2">
            {facts.map((f) => {
              const Icon = FACT_ICON[f.icon]
              return (
                <li key={f.label} className="flex items-center gap-2 rounded-full border border-border bg-card/70 px-4 py-2 text-sm backdrop-blur">
                  <Icon className="size-4 text-gold" aria-hidden="true" />
                  {f.label}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Stage */}
      <div className="relative mx-auto mt-6 h-[500px] max-w-6xl cursor-grab touch-pan-y select-none active:cursor-grabbing md:h-[640px]" style={{ perspective: '2100px', perspectiveOrigin: '50% 30%' }}>
        {/* floor glow + shadow under the ring */}
        <div aria-hidden="true" className="absolute top-[30%] left-1/2 h-[46%] w-[86%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(255,106,43,0.22),rgba(227,38,47,0.1)_55%,transparent)] blur-md" />
        <div aria-hidden="true" className="absolute top-[34%] left-1/2 h-[38%] w-[76%] -translate-x-1/2 rounded-[50%] border border-gold/15" />

        <div ref={ring} className="absolute top-[40%] left-1/2" style={{ transformStyle: 'preserve-3d' }}>
          {items.map((item, i) => {
            const popular = MOST_ORDERED.includes(item.slug)
            const isHover = hovered === i
            return (
              <div
                key={item.id}
                ref={(el) => {
                  cards.current[i] = el
                }}
                className="absolute -top-[90px] -left-[62px] w-[124px] md:-top-[115px] md:-left-[84px] md:w-[168px]"
                style={{ transformStyle: 'preserve-3d', willChange: 'transform' }}
              >
                <button
                  type="button"
                  onPointerEnter={() => {
                    setHovered(i)
                    brake(true)
                  }}
                  onPointerLeave={() => {
                    setHovered(null)
                    brake(false)
                  }}
                  onClick={() => {
                    if (dragDistance.current > 8) return // that was a spin, not a tap
                    add(item, imgs.current[i])
                  }}
                  className="group relative block w-full rounded-3xl border border-white/10 bg-card/95 p-2.5 text-left shadow-[0_30px_50px_-20px_rgba(0,0,0,0.9)] transition-[border-color,box-shadow] duration-300 hover:border-primary/60 hover:shadow-[0_40px_70px_-20px_rgba(0,0,0,0.95),0_0_40px_rgba(255,106,43,0.35)]"
                >
                  {/* The dish lifts out of the card on hover */}
                  <div
                    className="relative aspect-[4/3] rounded-2xl transition-transform duration-500 ease-[cubic-bezier(.2,.9,.25,1.3)]"
                    style={{ transform: isHover ? 'translate3d(0,-34px,70px) scale(1.18) rotate(-3deg)' : 'none' }}
                  >
                    <div className="absolute inset-0 overflow-hidden rounded-2xl bg-secondary shadow-[0_18px_30px_-12px_rgba(0,0,0,0.9)]">
                      <Image
                        ref={(el) => {
                          imgs.current[i] = el
                        }}
                        src={item.image!}
                        alt={item.name}
                        fill
                        sizes="200px"
                        draggable={false}
                        className="object-cover"
                      />
                    </div>
                    {popular && (
                      <span className="absolute -top-2 -right-2 z-10 flex items-center gap-1 rounded-full bg-gold px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-background shadow-lg">
                        <Star className="size-3" fill="currentColor" aria-hidden="true" />
                        Most ordered
                      </span>
                    )}
                    {!popular && item.tag && (
                      <span className="absolute -top-2 -right-2 z-10 flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-primary-foreground shadow-lg">
                        <Flame className="size-3" aria-hidden="true" />
                        {item.tag}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-end justify-between gap-2 px-0.5">
                    <div className="min-w-0">
                      <p className="line-clamp-2 font-display text-sm uppercase leading-tight md:text-base">{item.name}</p>
                      <p className="mt-0.5 flex items-center gap-2 font-display text-base text-gold md:text-lg">
                        {formatPrice(item.price)}
                        {(() => {
                          const r = ratingFor(item)
                          return r && r.count > 0 ? (
                            <span className="inline-flex items-center gap-0.5 font-sans text-[11px] font-semibold text-foreground/80">
                              <Star className="size-3 text-gold" fill="currentColor" aria-hidden="true" />
                              {r.avg.toFixed(1)}
                            </span>
                          ) : null
                        })()}
                      </p>
                    </div>
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-90">
                      <Plus className="size-4" aria-hidden="true" />
                      <span className="sr-only">Add {item.name} to basket</span>
                    </span>
                  </div>
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
