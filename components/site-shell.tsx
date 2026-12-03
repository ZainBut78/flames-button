import { CartBar } from '@/components/cart/cart-bar'
import { CartProvider } from '@/components/cart/cart-provider'
import { CartSheet } from '@/components/cart/cart-sheet'
import { MenuDataProvider } from '@/components/menu/menu-data'
import { ReviewsProvider } from '@/components/reviews/review-provider'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { WhatsAppButton } from '@/components/whatsapp-button'
import { toWaNumber } from '@/lib/hours'
import { getStorefront } from '@/server/services/storefront'

/**
 * Everything that wraps a customer-facing page: basket, ratings, menu data for the search,
 * header, footer, basket drawer and the WhatsApp button. The data is cached, so this is cheap.
 */
export async function SiteShell({ children, hideCartBar = false }: { children: React.ReactNode; hideCartBar?: boolean }) {
  const store = await getStorefront()
  // WhatsApp number: set WHATSAPP_NUMBER in .env (a number that is on WhatsApp). Until then the shop's public phone is used.
  const whatsapp = toWaNumber(process.env.WHATSAPP_NUMBER || store?.branch.phone || '')

  return (
    <CartProvider recommendations={store?.recommendations ?? []}>
      <ReviewsProvider>
        <MenuDataProvider categories={store?.categories ?? []}>
          <SiteHeader />
          <main>{children}</main>
          <SiteFooter branch={store?.branch ?? null} />
          {!hideCartBar && <CartBar />}
          <CartSheet />
          {whatsapp && <WhatsAppButton number={whatsapp} />}
        </MenuDataProvider>
      </ReviewsProvider>
    </CartProvider>
  )
}
