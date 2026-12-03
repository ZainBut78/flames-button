import type { Metadata } from 'next'
import { CheckoutClient } from '@/components/checkout/checkout-client'
import { SiteShell } from '@/components/site-shell'
import { getStorefront } from '@/server/services/storefront'

export const metadata: Metadata = { title: 'Checkout', robots: { index: false, follow: false } }

export default async function CheckoutPage() {
  const store = await getStorefront()
  const b = store?.branch
  // Card payments need Stripe keys; without them only cash is offered.
  const cardEnabled = !!process.env.STRIPE_SECRET_KEY && !!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY

  return (
    <SiteShell hideCartBar>
      {b ? (
        <CheckoutClient
          cardEnabled={cardEnabled}
          branch={{ id: b.id, name: b.name, phone: b.phone, line1: b.line1, city: b.city, postcode: b.postcode, hours: b.hours, acceptsDelivery: b.acceptsDelivery, acceptsCollection: b.acceptsCollection, acceptingOrders: b.acceptingOrders, prepTimeMinutes: b.prepTimeMinutes }}
        />
      ) : (
        <p className="px-4 pt-40 pb-24 text-center text-muted-foreground">Ordering is unavailable right now. Please call us.</p>
      )}
    </SiteShell>
  )
}
