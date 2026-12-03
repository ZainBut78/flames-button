/**
 * Client-safe menu types and helpers. The menu itself comes from the database
 * (server/services/storefront.ts); nothing here is hard-coded any more.
 */

/** A choice inside an option group, e.g. "Hot" in "Spice level". */
export type OptionChoice = { id: number; name: string; deltaPence: number }
/** e.g. "Spice level": pick 1 (required) · "Extras": pick up to 3 (optional) */
export type OptionGroup = { id: number; name: string; min: number; max: number; choices: OptionChoice[] }
/** What the customer picked for one basket line. */
export type ChosenOption = { id: number; group: string; name: string; deltaPence: number }

/** Basket line identity: same dish with the same options is one line. */
export const lineKey = (itemId: string, options: readonly ChosenOption[]) => `${itemId}:${options.map((o) => o.id).sort((a, b) => a - b).join('.')}`
export const unitPrice = (price: number, options: readonly ChosenOption[]) => price + options.reduce((s, o) => s + o.deltaPence, 0)

/** One product as the storefront UI sees it. `price` is integer PENCE. */
export type MenuItem = {
  /** Cart key — the product id as a string. */
  id: string
  productId: number
  slug: string
  name: string
  description: string
  price: number
  image: string | null
  category: string
  tag?: string | null
  isAvailable: boolean
  /** Average customer rating; null until the item has been rated. */
  rating?: { avg: number; count: number } | null
  /** Options the customer must/can choose (only present when the dish has any). */
  groups?: OptionGroup[]
}

export type MenuCategoryView = { slug: string; name: string; items: MenuItem[] }

/** Add-ons offered in the cart drawer ("Goes well with"). */
export type Recommendation = MenuItem & { group: 'side' | 'dip' | 'drink' | 'dessert' }

/** Only grill / BBQ dishes get the rising-smoke effect (not burgers, pizzas or wraps). */
const GRILL_CATEGORIES = ['kebabs', 'special-kebabs', 'seekh-kebab']
export const isGrilled = (item: Pick<MenuItem, 'category' | 'name'>) => GRILL_CATEGORIES.includes(item.category) && /BBQ|Shish|Seekh|Tikka/i.test(item.name)

/** The old site's "popular" list (Foodhub, Nov 2026) — shown with a "Most ordered" badge. */
export const MOST_ORDERED = ['regular-donner-wrap', 'large-cheesy-fries', 'large-fries', 'medium-donner-kebab', 'quarter-pounder-cheeseburger-meal']

export type HeroSlide = {
  item: MenuItem
  /** Transparent cut-out used for the hero animation. */
  heroImage: string
  eyebrow: string
  lines: readonly [string, string, string]
  copy: string
}

/** 649 → "£6.49". Accepts fractional values (animated counters) and rounds to whole pence. */
export function formatPrice(pence: number) {
  return `£${(Math.round(pence) / 100).toFixed(2)}`
}
