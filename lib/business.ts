/**
 * Facts about the business used on the About and Policy pages.
 * Fill in the empty ones when the client confirms them — they are shown only when set,
 * so nothing is ever invented on a public page.
 */
export const BUSINESS = {
  name: 'Flames Burton',
  domain: 'flamesburton.uk',
  /** Registered company / sole-trader name, e.g. "Flame Fast Food Ltd" */
  legalName: '',
  companyNumber: '',
  vatNumber: '',
  /** ICO data-protection registration number */
  icoNumber: '',
  /** Public contact e-mail for orders, complaints and data requests */
  email: '',
  /** Food Standards Agency hygiene rating (public, from the shop's listing) */
  hygiene: { rating: 4, inspected: 'April 2025', url: 'https://ratings.food.gov.uk' },
  /** Rating the shop's previous ordering page showed (Foodhub) — always shown with its source */
  externalRating: { value: 4.2, count: 687, source: 'Foodhub' },
  mapQuery: '23 Derby Street, Burton-on-Trent, DE14 2LA',
} as const

export const POLICIES_UPDATED = '22 November 2026'
