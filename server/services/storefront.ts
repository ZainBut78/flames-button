import 'server-only'
import { and, eq, min } from 'drizzle-orm'
import { cacheLife, cacheTag } from 'next/cache'
import { MOST_ORDERED, type HeroSlide, type MenuCategoryView, type MenuItem, type Recommendation } from '@/lib/menu'
import { db } from '@/server/db/client'
import { deliveryZones } from '@/server/db/schema/branches'
import type { OpeningSlot } from '@/server/lib/time'
import { listActiveBranches } from './branches'
import { getMenu, type MenuProduct } from './menu'

/** Cheapest delivery fee and minimum across a branch's zones — for the "£2 delivery" chip. */
async function deliverySummary(branchId: number) {
  'use cache'
  cacheTag('branches')
  cacheLife('hours')
  const [row] = await db()
    .select({ fee: min(deliveryZones.feePence), minOrder: min(deliveryZones.minOrderPence) })
    .from(deliveryZones)
    .where(and(eq(deliveryZones.branchId, branchId), eq(deliveryZones.isActive, true)))
  return row?.fee == null ? null : { feePence: Number(row.fee), minOrderPence: Number(row.minOrder ?? 0) }
}

/** From the old Foodhub store page (Nov 2026). Update when the client confirms new numbers. */
export const REVIEWS = { rating: 4.2, count: 687, source: 'Foodhub' } as const

/** Hero carousel: real menu items, drawn with the transparent burger cut-outs. */
const HERO = [
  {
    slug: 'spicy-dip-burger',
    heroImage: '/food/zinger.webp',
    eyebrow: "Burton's first",
    lines: ['Spicy', 'dip', 'burger.'],
    copy: 'Crispy chicken fillet, lettuce and creamy mayo, dipped in our in-house spicy sauce.',
  },
  {
    slug: 'half-pounder-cheeseburger',
    heroImage: '/food/double.webp',
    eyebrow: 'Half pounder',
    lines: ['Big', 'cheesy', 'bite.'],
    copy: 'A half-pound cheeseburger, cooked when you order it.',
  },
  {
    slug: 'quarter-pounder-chicken-steak-burger',
    heroImage: '/food/flames-classic.webp',
    eyebrow: 'Chicken steak',
    lines: ['Crispy', 'chicken', 'steak.'],
    copy: 'A quarter-pound chicken steak burger. Make it a meal with fries and a drink.',
  },
] as const

/**
 * The 3D "Burton's favourites" ring: the old site's most-ordered items (badged),
 * the shop's Must Try picks, then crowd-pleasers from each category — interleaved.
 */
const FAVOURITES = [
  ...MOST_ORDERED,
  'spicy-dip-burger',
  'bargain-bucket-10-pieces',
  '12-pepperoni-feast-pizza',
  'large-chicken-tikka-breast-kebab',
  'spicy-dip-burger-box',
  '12-meat-feast-pizza',
  'half-pounder-zinger-fillet-burger',
  'large-lamb-shish-kebab',
  'chicken-biriyani',
  '12-wings-chicken-wings-meal',
  'loaded-fries',
  '12-bbq-chicken-pizza',
  'special-kebab',
  'spicy-dip-wrap',
  '9-garlic-bread-with-cheese',
  'munch-box',
  'strawberry-milkshake',
]

function toItem(p: MenuProduct, category: string): MenuItem {
  return {
    id: String(p.id),
    productId: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    price: p.pricePence,
    image: p.imageUrl,
    category,
    tag: p.tag,
    isAvailable: p.isAvailable,
    rating: p.rating,
    groups: p.modifierGroups.length
      ? p.modifierGroups.map((g) => ({ id: g.id, name: g.name, min: g.minSelect, max: g.maxSelect, choices: g.modifiers.map((m) => ({ id: m.id, name: m.name, deltaPence: m.priceDeltaPence })) }))
      : undefined,
  }
}

export type StoreBranch = {
  id: number
  slug: string
  name: string
  phone: string
  line1: string
  line2: string | null
  city: string
  postcode: string
  hours: OpeningSlot[]
  acceptsDelivery: boolean
  acceptsCollection: boolean
  acceptingOrders: boolean
  prepTimeMinutes: number
}

/**
 * Everything the home page needs, from the (cached) menu and branch data.
 * Both sources are tagged, so admin edits show up immediately.
 */
export async function getStorefront() {
  const [branch] = await listActiveBranches()
  if (!branch) return null
  const menu = await getMenu(branch.slug)
  if (!menu) return null

  const categories: MenuCategoryView[] = menu.categories.map((c) => ({
    slug: c.slug,
    name: c.name,
    items: c.products.map((p) => toItem(p, c.slug)),
  }))
  const bySlug = new Map(categories.flatMap((c) => c.items).map((i) => [i.slug, i]))

  const heroSlides: HeroSlide[] = HERO.flatMap((h) => {
    const item = bySlug.get(h.slug)
    return item ? [{ item, heroImage: h.heroImage, eyebrow: h.eyebrow, lines: h.lines, copy: h.copy }] : []
  })
  const favourites = FAVOURITES.map((s) => bySlug.get(s)).filter((i): i is MenuItem => !!i?.image && i.isAvailable)

  // Cart drawer add-ons: dips, sides, drinks, desserts (ranked per cart on the client).
  const recommendations: Recommendation[] = []
  for (const c of categories) {
    for (const item of c.items) {
      if (!item.image || !item.isAvailable) continue
      if (c.slug === 'dips') recommendations.push({ ...item, group: 'dip' })
      else if (c.slug === 'drinks') recommendations.push({ ...item, group: 'drink' })
      else if (c.slug === 'desserts' || c.slug === 'ice-cream') recommendations.push({ ...item, group: 'dessert' })
      else if (c.slug === 'extras' && /fries|onion rings|mozzarella|wedges|jalapeno|samosa/i.test(item.name)) recommendations.push({ ...item, group: 'side' })
      else if (c.slug === 'garlic-breads' && /^9"/.test(item.name)) recommendations.push({ ...item, group: 'side' })
    }
  }

  const storeBranch: StoreBranch = {
    id: branch.id,
    slug: branch.slug,
    name: branch.name,
    phone: branch.phone,
    line1: branch.line1,
    line2: branch.line2,
    city: branch.city,
    postcode: branch.postcode,
    hours: branch.hours,
    acceptsDelivery: branch.acceptsDelivery,
    acceptsCollection: branch.acceptsCollection,
    acceptingOrders: branch.acceptingOrders,
    prepTimeMinutes: branch.prepTimeMinutes,
  }
  const delivery = branch.acceptsDelivery ? await deliverySummary(branch.id) : null
  return { branch: storeBranch, categories, heroSlides, favourites, recommendations, delivery, reviews: REVIEWS }
}

export type Storefront = NonNullable<Awaited<ReturnType<typeof getStorefront>>>
