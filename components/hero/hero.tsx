'use client'

import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { motion, useMotionValue, useTransform, animate } from 'motion/react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import { useRef, useState } from 'react'
import { formatPrice, type HeroSlide } from '@/lib/menu'
import { useCart } from '../cart/cart-provider'
import { Knife } from './knife'

gsap.registerPlugin(useGSAP)

const BANDS = [
  [0, 38],
  [38, 58],
  [58, 76],
  [76, 100],
] as const

const SPARKS = [
  { left: '18%', top: '28%' },
  { left: '82%', top: '22%' },
  { left: '12%', top: '62%' },
  { left: '88%', top: '58%' },
  { left: '30%', top: '12%' },
  { left: '70%', top: '80%' },
  { left: '24%', top: '84%' },
  { left: '64%', top: '8%' },
]

export function Hero({ slides: heroSlides }: { slides: HeroSlide[] }) {
  const root = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const { add } = useCart()
  const slide = heroSlides[index] ?? heroSlides[0]
  const item = slide?.item

  const dragX = useMotionValue(0)
  const glowX = useTransform(dragX, (v) => v * 0.35)
  const glowRotate = useTransform(dragX, [-200, 200], [-6, 6])

  const go = (dir: number) => setIndex((i) => (i + dir + heroSlides.length) % heroSlides.length)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      const q = gsap.utils.selector(root)

      mm.add(
        { motion: '(prefers-reduced-motion: no-preference)', reduce: '(prefers-reduced-motion: reduce)' },
        (ctx) => {
          const leftBands = q('.band-l')
          const rightBands = q('.band-r')
          const fan = (side: number) => (i: number) => side * (4 + i * 5)
          const fanY = (i: number) => (i - 1.5) * 5

          if (ctx.conditions?.reduce) {
            gsap.set(q('.half-l'), { x: -24, rotate: -4 })
            gsap.set(q('.half-r'), { x: 24, rotate: 4 })
            gsap.set(leftBands, { x: fan(-1), y: fanY })
            gsap.set(rightBands, { x: fan(1), y: fanY })
            gsap.set(q('.knife, .slash, .steam, .spark'), { opacity: 0 })
            gsap.set(q('.hero-line'), { yPercent: 0 })
            gsap.set(q('.hero-badge'), { scale: 1, opacity: 1 })
            return
          }

          const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

          tl.fromTo(q('.burger'), { y: -200 }, { y: 0, duration: 1, ease: 'elastic.out(1, 0.5)' }, 0)
            .fromTo(q('.shadow'), { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 0.7, duration: 0.9 }, 0.1)
            .set(q('.hero-line'), { yPercent: 110 }, 0)
            .set(q('.hero-badge'), { scale: 0, opacity: 0 }, 0)
            .fromTo(
              q('.knife'),
              { x: 260, y: -40, rotate: 25, opacity: 0 },
              { x: 0, rotate: -6, opacity: 1, duration: 0.6 },
              0.9,
            )
            .to(q('.knife'), { rotate: 0, duration: 0.25, ease: 'sine.inOut' }, '+=0.15')
            .addLabel('cut')
            .to(q('.knife'), { y: 220, duration: 0.22, ease: 'power4.in' }, 'cut')
            .fromTo(q('.slash'), { scaleY: 0, opacity: 1 }, { scaleY: 1, duration: 0.2, ease: 'power4.in' }, 'cut')
            .to(q('.slash'), { opacity: 0, duration: 0.35 }, 'cut+=0.22')
            .to(q('.knife'), { opacity: 0, x: 60, duration: 0.3 }, 'cut+=0.22')
            .to(q('.half-l'), { x: -24, rotate: -4, duration: 0.6, ease: 'back.out(2)' }, 'cut+=0.2')
            .to(q('.half-r'), { x: 24, rotate: 4, duration: 0.6, ease: 'back.out(2)' }, 'cut+=0.2')
            .to(leftBands, { x: fan(-1), y: fanY, stagger: 0.05, duration: 0.5, ease: 'back.out(2)' }, 'cut+=0.25')
            .to(rightBands, { x: fan(1), y: fanY, stagger: 0.05, duration: 0.5, ease: 'back.out(2)' }, 'cut+=0.25')
            .addLabel('reveal', 'cut+=0.5')
            .to(q('.hero-line'), { yPercent: 0, duration: 0.6, stagger: 0.08 }, 'reveal')
            .to(q('.hero-badge'), { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(3)' }, 'reveal+=0.35')

          q('.steam').forEach((el, i) => {
            tl.fromTo(
              el,
              { y: 20, opacity: 0, scaleY: 0.6 },
              { y: -70, opacity: 0.55, scaleY: 1.2, duration: 1.6, ease: 'sine.out', repeat: -1, delay: i * 0.45, repeatDelay: 0.2 },
              'cut+=0.4',
            )
          })
          q('.spark').forEach((el, i) => {
            tl.fromTo(
              el,
              { scale: 0, opacity: 0, y: 0 },
              {
                scale: 1,
                opacity: 1,
                y: -24,
                duration: 1.1,
                yoyo: true,
                repeat: -1,
                ease: 'sine.inOut',
                delay: (i % 4) * 0.2,
              },
              'cut+=0.3',
            )
          })
          tl.to(
            q('.glow'),
            { scale: 1.15, opacity: 0.95, duration: 1.4, repeat: -1, yoyo: true, ease: 'sine.inOut' },
            'cut',
          )
          tl.fromTo(
            q('.cta-glow'),
            { scale: 1, opacity: 0 },
            { scale: 1.25, opacity: 0.8, duration: 1.1, repeat: -1, yoyo: true, ease: 'sine.inOut' },
            'reveal+=0.6',
          )
        },
      )
      return () => mm.revert()
    },
    { scope: root, dependencies: [index], revertOnUpdate: true },
  )

  if (!slide || !item) return null

  return (
    <section ref={root} aria-roledescription="carousel" aria-label="Featured burgers" className="relative overflow-hidden pt-24 pb-14 md:pt-28">
      <div className="mx-auto grid max-w-6xl items-center gap-6 px-4 md:grid-cols-2 md:gap-10">
        <div className="order-2 md:order-1" aria-live="polite">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-gold">{slide.eyebrow}</p>
          <h1 className="font-display text-[clamp(3rem,13vw,6.5rem)] uppercase leading-[0.88]">
            {slide.lines.map((line, i) => (
              <span key={`${index}-${i}`} className="block overflow-hidden pb-1">
                <span className={`hero-line block ${i === 1 ? 'text-primary' : ''}`}>{line}</span>
              </span>
            ))}
          </h1>
          <p className="mt-4 max-w-sm text-pretty text-foreground/75">{slide.copy}</p>
          <div className="mt-6 flex items-center gap-5">
            <div className="relative">
              <span aria-hidden="true" className="cta-glow absolute inset-0 rounded-full bg-glow opacity-0 blur-xl" />
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                whileHover={{ scale: 1.03 }}
                onClick={() => add({ ...item, image: item.image ?? slide.heroImage }, stageRef.current)}
                className="relative rounded-full bg-primary px-7 py-4 font-semibold uppercase tracking-wide text-primary-foreground"
              >
                Order now
              </motion.button>
            </div>
            <span className="text-sm text-foreground/60">{item.name}</span>
          </div>
        </div>

        <div className="order-1 md:order-2">
          <div className="relative mx-auto aspect-square w-full max-w-[520px] select-none">
            <motion.div
              aria-hidden="true"
              style={{ x: glowX, rotate: glowRotate }}
              className="absolute inset-[12%]"
            >
              <div className="glow size-full rounded-full bg-[radial-gradient(circle,var(--glow)_0%,color-mix(in_oklab,var(--glow)_40%,transparent)_40%,transparent_70%)] opacity-70" />
            </motion.div>

            <motion.div
              key={index}
              ref={stageRef}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.6}
              style={{ x: dragX }}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60 || info.velocity.x < -500) go(1)
                else if (info.offset.x > 60 || info.velocity.x > 500) go(-1)
                animate(dragX, 0, { type: 'spring', stiffness: 300, damping: 30 })
              }}
              className="absolute inset-0 cursor-grab active:cursor-grabbing"
            >
              <div className="shadow absolute bottom-[10%] left-1/2 h-[9%] w-[62%] -translate-x-1/2 rounded-[50%] bg-black/80 blur-xl" />
              <div className="burger absolute inset-[6%]">
                {(['l', 'r'] as const).map((side) => (
                  <div key={side} className={`half-${side} absolute inset-0`} style={{ transformOrigin: side === 'l' ? '40% 80%' : '60% 80%' }}>
                    {BANDS.map(([top, bottom], i) => (
                      <div
                        key={i}
                        className={`band-${side} absolute inset-0`}
                        style={{
                          clipPath:
                            side === 'l'
                              ? `inset(${top}% 50% ${Math.max(0, 100 - bottom - 0.6)}% 0)`
                              : `inset(${top}% 0 ${Math.max(0, 100 - bottom - 0.6)}% 50%)`,
                        }}
                      >
                        <Image
                          src={slide.heroImage}
                          alt={side === 'l' && i === 0 ? item.name : ''}
                          fill
                          sizes="(min-width: 768px) 480px, 90vw"
                          priority={index === 0 && side === 'l' && i === 0}
                          loading={index === 0 ? 'eager' : undefined}
                          draggable={false}
                          className="object-contain"
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div aria-hidden="true" className="slash absolute top-[4%] left-[calc(50%-2px)] h-[90%] w-1 origin-top opacity-0 rounded-full bg-white shadow-[0_0_24px_8px_rgba(255,255,255,0.8)]" />
              <Knife className="knife absolute top-[-6%] left-[calc(50%-1.5rem)] h-[46%] w-12 opacity-0 drop-shadow-[0_8px_16px_rgba(0,0,0,0.6)]" />

              {[38, 50, 62].map((left) => (
                <span
                  key={left}
                  aria-hidden="true"
                  className="steam absolute top-[8%] h-24 w-6 rounded-full bg-white/50 opacity-0 blur-md"
                  style={{ left: `${left}%` }}
                />
              ))}
              {SPARKS.map((pos, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className="spark absolute size-2 rounded-full bg-gold opacity-0 shadow-[0_0_10px_3px_var(--gold)]"
                  style={pos}
                />
              ))}
            </motion.div>

            <div className="hero-badge pointer-events-none absolute top-[6%] right-[4%] grid size-24 rotate-12 place-items-center rounded-full bg-gold text-center text-background shadow-xl md:size-28">
              <span className="font-display text-xl leading-none md:text-2xl">
                <span className="block text-[10px] font-sans font-bold uppercase tracking-widest">Only</span>
                {formatPrice(item.price)}
              </span>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-center gap-4">
            <button type="button" onClick={() => go(-1)} className="grid size-10 place-items-center rounded-full border border-border hover:bg-secondary">
              <ChevronLeft className="size-5" aria-hidden="true" />
              <span className="sr-only">Previous slide</span>
            </button>
            <div className="flex gap-2">
              {heroSlides.map((s, i) => (
                <button
                  key={s.item.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-current={i === index}
                  className="relative h-2 w-8 overflow-hidden rounded-full bg-foreground/20"
                >
                  {i === index && <motion.span layoutId="hero-dot" className="absolute inset-0 rounded-full bg-primary" />}
                  <span className="sr-only">Show slide {i + 1}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => go(1)} className="grid size-10 place-items-center rounded-full border border-border hover:bg-secondary">
              <ChevronRight className="size-5" aria-hidden="true" />
              <span className="sr-only">Next slide</span>
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-foreground/50 md:hidden">Swipe the burger</p>
        </div>
      </div>
    </section>
  )
}
