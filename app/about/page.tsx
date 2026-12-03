import { Clock, MapPin, Phone, ShieldCheck, Truck } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { SiteShell } from '@/components/site-shell'
import { BUSINESS } from '@/lib/business'
import { formatUkPhone, summariseHours } from '@/lib/hours'
import { formatPrice } from '@/lib/menu'
import { getStorefront } from '@/server/services/storefront'

export const metadata: Metadata = {
  title: 'About us',
  description: 'Flames Burton is a late-night takeaway on Derby Street, Burton-on-Trent, serving burgers, pizzas, kebabs, southern fried chicken and biryani cooked to order.',
  alternates: { canonical: '/about' },
}

const TILES: { slug: string; title: string; text: string }[] = [
  { slug: 'spicy-dip-burger-box', title: 'Burgers', text: 'Quarter and half pounders, chicken fillet and zinger burgers — plus our spicy dip burger.' },
  { slug: '12-pepperoni-feast-pizza', title: 'Pizzas', text: 'Hand-topped pizzas in 9", 12" and 14", from classic margherita to meat feast.' },
  { slug: 'large-lamb-shish-kebab', title: 'Kebabs', text: 'Donner, chicken tikka and lamb shish on naan or in a tray, with fries.' },
  { slug: 'bargain-bucket-10-pieces', title: 'Fried chicken', text: 'Southern fried chicken, wings, strips and nuggets — cooked fresh.' },
  { slug: 'chicken-biriyani', title: 'Biryani', text: 'A fragrant chicken biryani, new on the menu.' },
  { slug: 'chocolate-cake-slice', title: 'Sides & sweets', text: 'Loaded fries, garlic bread, dips, desserts and Ben & Jerry’s.' },
]

export default async function AboutPage() {
  const store = await getStorefront()
  const branch = store?.branch
  const hours = branch ? summariseHours(branch.hours) : []
  const photo = new Map((store?.categories ?? []).flatMap((c) => c.items).map((i) => [i.slug, i.image]))
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BUSINESS.mapQuery)}`

  return (
    <SiteShell>
      <div className="mx-auto max-w-6xl px-4 pt-28 pb-16 md:pt-32">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">About us</p>
        <h1 className="mt-2 max-w-3xl font-display text-5xl uppercase leading-[0.95] md:text-7xl">
          Burton&apos;s late-night <span className="text-primary">kitchen</span>
        </h1>
        <div className="mt-6 max-w-2xl space-y-4 text-lg text-foreground/80">
          <p>
            Flames Burton is a takeaway on Derby Street in Burton-on-Trent. We cook burgers, pizzas, kebabs, southern fried chicken and biryani to order, and we stay open late for the people who need dinner when everywhere else has shut.
          </p>
          <p>
            Our spicy dip burger — crispy chicken dipped in our own spicy sauce — is the one we&apos;re proudest of. Everything else on the menu is the food you&apos;d expect from a proper takeaway, made properly: hot, generous and on time.
          </p>
        </div>

        {/* At a glance */}
        <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <li className="rounded-3xl border border-border bg-card p-5">
            <Clock className="size-6 text-gold" aria-hidden="true" />
            <p className="mt-3 font-display text-xl uppercase">Open late</p>
            {hours.map((h) => (
              <p key={h.days} className="mt-1 text-sm text-muted-foreground">
                <span className="text-foreground/90">{h.days}</span> {h.hours}
              </p>
            ))}
          </li>
          <li className="rounded-3xl border border-border bg-card p-5">
            <Truck className="size-6 text-gold" aria-hidden="true" />
            <p className="mt-3 font-display text-xl uppercase">Delivery &amp; collection</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {store?.delivery ? `${formatPrice(store.delivery.feePence)} delivery on orders over ${formatPrice(store.delivery.minOrderPence)}. ` : ''}
              Or collect from us, usually ready in about 20 minutes.
            </p>
          </li>
          <li className="rounded-3xl border border-border bg-card p-5">
            <ShieldCheck className="size-6 text-gold" aria-hidden="true" />
            <p className="mt-3 font-display text-xl uppercase">Food hygiene {BUSINESS.hygiene.rating}/5</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Rated “Good” by the Food Standards Agency (inspected {BUSINESS.hygiene.inspected}).{' '}
              <a href={BUSINESS.hygiene.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                See the rating
              </a>
            </p>
          </li>
          <li className="rounded-3xl border border-border bg-card p-5">
            <MapPin className="size-6 text-gold" aria-hidden="true" />
            <p className="mt-3 font-display text-xl uppercase">Find us</p>
            {branch && (
              <address className="mt-1 text-sm not-italic text-muted-foreground">
                {branch.line1}, {branch.city}, {branch.postcode}
              </address>
            )}
            <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-primary hover:underline">
              Open in Google Maps
            </a>
          </li>
        </ul>

        {/* What we cook */}
        <h2 className="mt-16 mb-6 font-display text-4xl uppercase">What we cook</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TILES.map((t) => {
            const src = photo.get(t.slug)
            return (
              <li key={t.title} className="group overflow-hidden rounded-3xl border border-border bg-card">
                <div className="relative aspect-[16/10] overflow-hidden bg-secondary">
                  {src && <Image src={src} alt="" fill sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-105" />}
                </div>
                <div className="p-5">
                  <h3 className="font-display text-2xl uppercase">{t.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{t.text}</p>
                </div>
              </li>
            )
          })}
        </ul>

        {/* Contact */}
        <section className="mt-16 flex flex-col items-start justify-between gap-6 rounded-3xl border border-border bg-[radial-gradient(120%_120%_at_0%_0%,#3a1a10_0%,#1a0c07_70%)] p-8 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-4xl uppercase leading-none">Hungry?</h2>
            <p className="mt-2 text-muted-foreground">Order online, or call us and we&apos;ll take your order over the phone.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/#menu" className="rounded-full bg-primary px-7 py-3.5 font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30">
              See the menu
            </Link>
            {branch && (
              <a href={`tel:${branch.phone}`} className="flex items-center gap-2 rounded-full border border-border px-6 py-3.5 font-semibold hover:border-gold">
                <Phone className="size-4 text-gold" aria-hidden="true" />
                {formatUkPhone(branch.phone)}
              </a>
            )}
          </div>
        </section>
      </div>
    </SiteShell>
  )
}
