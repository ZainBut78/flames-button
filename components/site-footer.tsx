import Link from 'next/link'
import { formatUkPhone, summariseHours, type Slot } from '@/lib/hours'
import { CurrentYear } from './current-year'

type FooterBranch = { name: string; phone: string; line1: string; line2: string | null; city: string; postcode: string; hours: Slot[] }

const LINKS = [
  { href: '/about', label: 'About us' },
  { href: '/reviews', label: 'Reviews' },
  { href: '/policies', label: 'Policies' },
  { href: '/policies#privacy', label: 'Privacy' },
  { href: '/policies#allergens', label: 'Allergens' },
]

export function SiteFooter({ branch }: { branch: FooterBranch | null }) {
  const hours = branch ? summariseHours(branch.hours) : []
  return (
    <footer id="locations" className="border-t border-border pb-28">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-3">
        <div>
          <p className="font-display text-3xl text-primary">FLAMES BURTON</p>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">Burgers · Pizza · Kebabs</p>
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">Burgers, pizzas, kebabs and southern fried chicken — cooked to order in Burton-on-Trent.</p>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-foreground/80 transition-colors hover:text-primary">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-semibold uppercase tracking-wide">Find us</h2>
          {branch && (
            <address className="mt-3 space-y-1 text-sm not-italic text-muted-foreground">
              <p>{branch.line1}</p>
              {branch.line2 && <p>{branch.line2}</p>}
              <p>
                {branch.city}, {branch.postcode}
              </p>
            </address>
          )}
          {hours.length > 0 && (
            <dl className="mt-4 space-y-1 text-sm">
              {hours.map((h) => (
                <div key={h.days} className="flex gap-3">
                  <dt className="min-w-24 text-muted-foreground">{h.days}</dt>
                  <dd>{h.hours}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {branch && (
          <div>
            <h2 className="font-semibold uppercase tracking-wide">Call to order</h2>
            <a href={`tel:${branch.phone}`} className="mt-3 inline-block font-display text-3xl text-gold hover:underline">
              {formatUkPhone(branch.phone)}
            </a>
          </div>
        )}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        © <CurrentYear /> Flames Burton · <Link href="/policies" className="hover:text-foreground">Privacy, terms &amp; allergens</Link>
      </p>
    </footer>
  )
}
