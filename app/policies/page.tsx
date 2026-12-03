import type { Metadata } from 'next'
import { SiteShell } from '@/components/site-shell'
import { BUSINESS, POLICIES_UPDATED } from '@/lib/business'
import { formatUkPhone } from '@/lib/hours'
import { getStorefront } from '@/server/services/storefront'

export const metadata: Metadata = {
  title: 'Privacy, terms, refunds & allergens',
  description: 'How Flames Burton uses your data, our terms of sale, cancellations and refunds, allergen information and cookies.',
  alternates: { canonical: '/policies' },
}

const SECTIONS = [
  { id: 'privacy', label: 'Privacy' },
  { id: 'terms', label: 'Terms of sale' },
  { id: 'refunds', label: 'Cancellations & refunds' },
  { id: 'allergens', label: 'Allergens' },
  { id: 'cookies', label: 'Cookies' },
]

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 border-t border-border pt-10">
      <h2 className="font-display text-4xl uppercase leading-none md:text-5xl">{title}</h2>
      <div className="mt-6 space-y-4 text-foreground/85 [&_a]:text-primary [&_a:hover]:underline [&_h3]:mt-8 [&_h3]:font-display [&_h3]:text-2xl [&_h3]:uppercase [&_h3]:text-foreground [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6">{children}</div>
    </section>
  )
}

export default async function PoliciesPage() {
  const store = await getStorefront()
  const b = store?.branch
  const phone = b ? formatUkPhone(b.phone) : ''
  const address = b ? `${b.line1}, ${b.city}, ${b.postcode}` : BUSINESS.mapQuery
  const who = BUSINESS.legalName ? `${BUSINESS.legalName}, trading as ${BUSINESS.name}` : BUSINESS.name
  const contact = (
    <>
      {phone && (
        <>
          by phone on <a href={`tel:${b!.phone}`}>{phone}</a>
        </>
      )}
      {BUSINESS.email && (
        <>
          {phone ? ', ' : ''}by email at <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
        </>
      )}
      {` or in writing at ${address}`}
    </>
  )

  return (
    <SiteShell>
      <div className="mx-auto max-w-4xl px-4 pt-28 pb-16 md:pt-32">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold">The small print, in plain English</p>
        <h1 className="mt-2 font-display text-5xl uppercase leading-[0.95] md:text-7xl">Policies</h1>
        <p className="mt-3 text-sm text-muted-foreground">Last updated {POLICIES_UPDATED}.</p>

        <nav aria-label="On this page" className="sticky top-16 z-20 -mx-4 mt-8 overflow-x-auto border-y border-border/60 bg-background/85 px-4 py-3 backdrop-blur-md [scrollbar-width:none]">
          <ul className="flex w-max gap-2">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block rounded-full border border-border px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors hover:border-primary hover:text-primary">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-10 space-y-12">
          <Section id="privacy" title="Privacy">
            <p>
              This explains what personal information {who} (“we”, “us”) collects when you use this website or order from us, why we use it, and your rights under UK data protection law (UK GDPR and the Data Protection Act 2018). We are the “controller” of your information.
              {BUSINESS.icoNumber ? ` Our ICO registration number is ${BUSINESS.icoNumber}.` : ''}
            </p>
            <h3>What we collect</h3>
            <ul>
              <li>
                <strong>Order details:</strong> your name, phone number, email, delivery address (for delivery), what you ordered, any notes, and how you paid. We never see or store your card number — card payments are handled by our payment provider, Stripe.
              </li>
              <li>
                <strong>Your account</strong> (if you make one): name, email, a securely scrambled password or your Google sign-in, saved addresses and your order history.
              </li>
              <li>
                <strong>Reviews and ratings</strong> you choose to post, with the name you give.
              </li>
              <li>
                <strong>Technical data:</strong> a scrambled (hashed) version of your IP address to stop abuse and spam, and basic server logs for security.
              </li>
            </ul>
            <h3>Why we use it</h3>
            <ul>
              <li>To take, prepare, deliver and refund your order — this is needed to carry out our contract with you.</li>
              <li>To email you about your order and account (confirmations, delivery updates, password resets).</li>
              <li>To keep the website secure and prevent fraud and abuse — our legitimate interest.</li>
              <li>To keep accounting and tax records — a legal obligation.</li>
              <li>To send you offers by email, only if you tick the box to say yes. You can change your mind at any time.</li>
            </ul>
            <h3>Who we share it with</h3>
            <p>Only the people who need it to do the job: our delivery drivers (name, address, phone), our payment provider (Stripe), our email and website hosting providers, and our accountants. We do not sell your data, and we do not use it for advertising profiles.</p>
            <h3>How long we keep it</h3>
            <ul>
              <li>Order and payment records: 6 years, for tax and accounting.</li>
              <li>Your account: until you delete it. You can delete it yourself from your account page; your past orders are then kept without your name or contact details.</li>
              <li>Reviews: until you ask us to remove them.</li>
            </ul>
            <h3>Your rights</h3>
            <p>You can ask to see the information we hold about you (your account page can export it), to correct it, to delete it, to restrict or object to how we use it, and to receive it in a portable format. To use any of these, contact us {contact}.</p>
            <p>
              If you&apos;re unhappy with how we handle your data you can complain to the Information Commissioner&apos;s Office at <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener noreferrer">ico.org.uk</a> or on 0303 123 1113.
            </p>
          </Section>

          <Section id="terms" title="Terms of sale">
            <ul>
              <li>
                <strong>Who you&apos;re buying from:</strong> {who}, {address}.
                {BUSINESS.companyNumber ? ` Company number ${BUSINESS.companyNumber}.` : ''}
                {BUSINESS.vatNumber ? ` VAT number ${BUSINESS.vatNumber}.` : ''}
              </li>
              <li>
                <strong>Prices</strong> are in pounds sterling and include VAT where it applies. Delivery charges and any minimum order are shown before you pay.
              </li>
              <li>
                <strong>Your order</strong> is an offer to buy. A contract is formed when we accept it (you&apos;ll see this on your order tracking page and receive an email). We may decline an order, for example if we are too busy, an item has run out, or the address is outside our delivery area — if you&apos;ve already paid by card you&apos;ll be refunded in full.
              </li>
              <li>
                <strong>Delivery</strong> is available to the postcodes we serve; we tell you straight away if yours is outside the area. Times shown are estimates, not guarantees, and busy periods and weather can affect them. Please be available to receive your order and make sure the address and phone number are correct.
              </li>
              <li>
                <strong>Payment</strong> is by card (securely through Stripe) or cash on delivery or collection. Please have the right money ready if paying cash.
              </li>
              <li>
                <strong>Food safety:</strong> our food is made to be eaten hot and soon after it is prepared. We can&apos;t take responsibility for food that is reheated or kept before eating.
              </li>
              <li>
                <strong>Our responsibility:</strong> we&apos;re responsible for foreseeable loss or damage caused by our failing to take reasonable care. Nothing in these terms limits your legal rights as a consumer, or our liability where the law doesn&apos;t allow it.
              </li>
              <li>These terms are governed by the law of England and Wales.</li>
            </ul>
          </Section>

          <Section id="refunds" title="Cancellations & refunds">
            <ul>
              <li>
                <strong>Changed your mind?</strong> Because our food is freshly prepared and perishable, the 14-day right to cancel for online purchases does not apply to it. But please call us straight away {phone && <>on <a href={`tel:${b!.phone}`}>{phone}</a></>} — if we haven&apos;t started cooking, we&apos;ll gladly cancel and refund you.
              </li>
              <li>
                <strong>Something wrong with your order?</strong> If an item is missing, wrong, or not as it should be, tell us within 24 hours — a photo helps — and we&apos;ll replace it or refund you.
              </li>
              <li>
                <strong>If we cancel or can&apos;t deliver,</strong> we&apos;ll refund you in full.
              </li>
              <li>
                <strong>How refunds are paid:</strong> to the card you used, normally within 5–10 working days of us issuing it (your bank sets the final timing). Cash orders are refunded in person.
              </li>
            </ul>
            <p>To raise a complaint or ask for a refund, contact us {contact}.</p>
          </Section>

          <Section id="allergens" title="Allergens">
            <p>
              If you have a food allergy or intolerance, <strong>please tell us before you order</strong> — call {phone ? <a href={`tel:${b!.phone}`}>{phone}</a> : 'us'} and we&apos;ll go through exactly what&apos;s in the dish you want.
            </p>
            <p>The 14 allergens we are required to tell you about are:</p>
            <ul className="grid list-none gap-1.5 !pl-0 sm:grid-cols-2">
              {['Celery', 'Cereals containing gluten (wheat, rye, barley, oats)', 'Crustaceans', 'Eggs', 'Fish', 'Lupin', 'Milk', 'Molluscs', 'Mustard', 'Tree nuts', 'Peanuts', 'Sesame', 'Soya', 'Sulphur dioxide / sulphites'].map((a) => (
                <li key={a} className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
                  {a}
                </li>
              ))}
            </ul>
            <p>
              Our kitchen handles all of these. Dishes are prepared in the same space, with shared fryers, grills and equipment, so we <strong>cannot guarantee that any dish is completely free</strong> of any allergen, even if it doesn&apos;t include it as an ingredient. Recipes and suppliers can change, so always check with us each time you order.
            </p>
          </Section>

          <Section id="cookies" title="Cookies">
            <p>We keep this simple. We only use what the website needs to work, and we do not use advertising or tracking cookies.</p>
            <ul>
              <li>
                <strong>Sign-in cookie</strong> — set only if you sign in, so we know it&apos;s you from one page to the next. It&apos;s removed when you sign out.
              </li>
              <li>
                <strong>Your basket</strong> — kept in your browser&apos;s own storage so it survives a refresh. It never leaves your device until you place an order.
              </li>
              <li>
                <strong>Card payments</strong> — if you pay by card, Stripe may set its own cookies on the payment form to prevent fraud.
              </li>
            </ul>
            <p>Because these are strictly necessary, we don&apos;t need to ask for consent. If we ever add analytics or marketing cookies we&apos;ll ask you first.</p>
          </Section>
        </div>
      </div>
    </SiteShell>
  )
}
