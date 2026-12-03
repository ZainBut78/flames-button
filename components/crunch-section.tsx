'use client'

import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Image from 'next/image'
import { useRef } from 'react'

gsap.registerPlugin(useGSAP, ScrollTrigger)

const FACTS = [
  { k: '11', label: 'Secret spices', body: 'Blended in-house and rubbed in overnight.' },
  { k: '0', label: 'Frozen fillets', body: 'Fresh chicken, hand-breaded every morning.' },
  { k: '24h', label: 'Marinade', body: 'So the flavor goes all the way to the bone.' },
]

export function CrunchSection() {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const tl = gsap.timeline({
          scrollTrigger: { trigger: root.current, start: 'top top', end: '+=150%', scrub: 0.6, pin: true },
        })
        tl.fromTo('.crunch-bucket', { rotateX: 50, rotateY: -35, scale: 0.6, y: 80 }, { rotateX: 0, rotateY: 25, scale: 1.05, y: 0, ease: 'none' }, 0)
          .fromTo('.crunch-ring', { rotateX: 70, scale: 0.5, opacity: 0 }, { rotateX: 70, scale: 1.2, opacity: 1, ease: 'none' }, 0)
          .fromTo('.crunch-title', { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, ease: 'power2.out', duration: 0.4 }, 0)
          .fromTo(
            '.crunch-fact',
            { z: -300, rotateY: -40, opacity: 0 },
            { z: 0, rotateY: 0, opacity: 1, stagger: 0.15, duration: 0.5, ease: 'power2.out' },
            0.25,
          )
      })
      return () => mm.revert()
    },
    { scope: root },
  )

  return (
    <section id="crunch" ref={root} className="relative flex min-h-[100svh] items-center overflow-hidden bg-secondary/40">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-16 md:grid-cols-2" style={{ perspective: 1200 }}>
        <div className="relative mx-auto aspect-square w-full max-w-[440px]" style={{ transformStyle: 'preserve-3d' }}>
          <div aria-hidden="true" className="crunch-ring absolute inset-[8%] rounded-full border-[10px] border-primary/60" />
          <div aria-hidden="true" className="absolute inset-[20%] rounded-full bg-glow/40 blur-3xl" />
          <div className="crunch-bucket relative size-full">
            <Image src="/food/bucket.webp" alt="A pile of crispy golden fried chicken" fill sizes="(min-width: 768px) 440px, 90vw" className="object-contain drop-shadow-[0_30px_30px_rgba(0,0,0,0.6)]" />
          </div>
        </div>
        <div style={{ transformStyle: 'preserve-3d' }}>
          <h2 className="crunch-title font-display text-5xl uppercase leading-[0.9] md:text-7xl">
            The crunch is <span className="text-primary">earned.</span>
          </h2>
          <ul className="mt-8 flex flex-col gap-3">
            {FACTS.map((f) => (
              <li key={f.label} className="crunch-fact flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
                <span className="font-display min-w-16 text-4xl text-gold">{f.k}</span>
                <div>
                  <p className="font-semibold uppercase tracking-wide">{f.label}</p>
                  <p className="text-sm text-muted-foreground">{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
