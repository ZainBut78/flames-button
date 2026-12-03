import { ArrowLeft, Clock, MapPin, ShoppingBag } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'

export const metadata: Metadata = { robots: { index: false, follow: false } }

const PERKS = [
  { icon: ShoppingBag, text: 'Reorder your favourites in two taps' },
  { icon: MapPin, text: 'Save your delivery addresses' },
  { icon: Clock, text: 'Track every order, start to finish' },
]

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[radial-gradient(110%_90%_at_30%_20%,#4a1d0e_0%,#1a0c07_60%,#0e0704_100%)] lg:block">
        <div aria-hidden="true" className="absolute top-1/2 left-1/2 size-[70%] -translate-x-1/2 -translate-y-[45%] rounded-full bg-glow/30 blur-3xl" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Link href="/" className="flex flex-col leading-none" aria-label="Flames Burton home">
            <span className="font-display text-3xl tracking-wide text-primary">FLAMES BURTON</span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">Burgers · Pizza · Kebabs</span>
          </Link>
          <div className="relative mx-auto aspect-square w-full max-w-md">
            <Image src="/food/zinger.webp" alt="" fill priority sizes="448px" className="object-contain drop-shadow-[0_40px_40px_rgba(0,0,0,0.6)]" />
          </div>
          <div>
            <p className="font-display text-5xl uppercase leading-[0.95]">
              Hot food, <span className="text-primary">fast.</span>
            </p>
            <ul className="mt-6 space-y-3">
              {PERKS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-foreground/80">
                  <span className="grid size-9 place-items-center rounded-full bg-card/80 text-gold">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      <main className="flex flex-col">
        <header className="flex items-center justify-between px-5 py-4 lg:justify-end">
          <Link href="/" className="font-display text-2xl tracking-wide text-primary lg:hidden">
            FLAMES BURTON
          </Link>
          <Link href="/" className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to the menu
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center px-5 py-8">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </main>
    </div>
  )
}
