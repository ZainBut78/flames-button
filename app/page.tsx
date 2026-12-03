import { CrunchSection } from '@/components/crunch-section'
import { Hero } from '@/components/hero/hero'
import { MenuSection } from '@/components/menu/menu-section'
import { SiteShell } from '@/components/site-shell'
import { usualClose } from '@/lib/hours'
import { formatPrice } from '@/lib/menu'
import { getStorefront } from '@/server/services/storefront'

export default async function Page() {
  // Menu, branch and delivery data are cached and tagged — admin edits show up immediately.
  const store = await getStorefront()
  const closes = store ? usualClose(store.branch.hours) : null

  const facts = store
    ? [
        { icon: 'star' as const, label: `${store.reviews.rating}★ from ${store.reviews.count} reviews` },
        ...(store.delivery ? [{ icon: 'truck' as const, label: `${formatPrice(store.delivery.feePence)} delivery · ${formatPrice(store.delivery.minOrderPence)} min` }] : []),
        ...(closes ? [{ icon: 'clock' as const, label: `Open late — till ${closes}` }] : []),
      ]
    : []

  return (
    <SiteShell>
      <Hero slides={store?.heroSlides ?? []} />
      {store && <MenuSection favourites={{ items: store.favourites, facts }} />}
      <CrunchSection />
    </SiteShell>
  )
}
