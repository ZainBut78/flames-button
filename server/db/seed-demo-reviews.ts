/**
 * DEVELOPMENT ONLY: fills product_reviews with clearly-flagged demo ratings so the
 * rating UI can be previewed. These rows have is_demo = 1, are ignored by the app in
 * production, and this script refuses to run there.
 *
 * Why: the UK DMCC Act 2024 bans fake consumer reviews. Real ratings come only from
 * customers. Remove demo rows any time with `pnpm db:clear-demo-reviews`.
 *
 *   pnpm db:demo-reviews         → (re)create demo ratings
 *   pnpm db:clear-demo-reviews   → delete every demo rating
 */
import { eq, isNull, and } from 'drizzle-orm'
import { closeDb, db } from './client'
import { products } from './schema/menu'
import { productReviews, storeReviews } from './schema/reviews'

const clearOnly = process.argv.includes('--clear')

if (process.env.NODE_ENV === 'production' && !clearOnly) {
  console.error('✗ Refusing to create demo reviews in production.')
  process.exit(1)
}

const NAMES = ['Sam', 'Aisha', 'Tom', 'Priya', 'Jack', 'Chloe', 'Imran', 'Megan', 'Dan', 'Zara', 'Liam', 'Hannah', 'Kyle', 'Sofia', 'Ryan', 'Amira', 'Josh', 'Ellie', 'Bilal', 'Lucy']
const COMMENTS = [
  'Arrived hot and tasted great.',
  'Good portion for the price.',
  'Really tasty, will order again.',
  'Bit late but the food was spot on.',
  'Lovely and fresh.',
  'Decent, nothing special.',
  'My go-to on a Friday night.',
  'Kids loved it.',
  'Could have been hotter when it arrived.',
  'Great flavour, generous portion.',
]

// Deterministic pseudo-random so re-runs look the same.
let seed = 42
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]

function rating(bias: number) {
  const r = rand()
  // bias in [0..1]: higher → more 5s
  if (r < 0.42 + bias * 0.25) return 5
  if (r < 0.8 + bias * 0.08) return 4
  if (r < 0.93) return 3
  if (r < 0.975) return 2
  return 1
}

async function main() {
  const conn = db()
  const removed = await conn.delete(productReviews).where(eq(productReviews.isDemo, true))
  const removedStore = await conn.delete(storeReviews).where(eq(storeReviews.isDemo, true))
  console.log(`• removed existing demo reviews (${(Array.isArray(removed) ? removed[0] : removed as { affectedRows?: number })?.affectedRows ?? 0} dish, ${(Array.isArray(removedStore) ? removedStore[0] : removedStore as { affectedRows?: number })?.affectedRows ?? 0} store)`)
  if (clearOnly) return

  // A handful of sample store reviews for the /reviews page preview (localhost only).
  const SAMPLE: [string, number, string][] = [
    ["Sam J.", 5, "Ordered the spicy dip burger box and it was properly hot when it arrived. Portion was generous too. Will be ordering again."],
    ["Aisha K.", 5, "Best kebab in Burton by a mile. Lovely fresh naan and the garlic sauce is spot on."],
    ["Tom R.", 4, "Pizza was great, nice and cheesy. Delivery took a little longer than quoted on a busy Saturday but the food made up for it."],
    ["Priya S.", 5, "Open late when nothing else is. Chicken biryani was full of flavour and the lad on the phone was really helpful."],
    ["Jack M.", 4, "Good value, big portions. Loaded fries are a must."],
    ["Chloe B.", 3, "Food was tasty but my wings were a bit lukewarm. Staff were quick to sort it out though."],
  ]
  await conn.insert(storeReviews).values(SAMPLE.map(([authorName, rating, comment], i) => ({ authorName, rating, comment, status: 'published' as const, isDemo: true, createdAt: new Date(Date.now() - (i * 5 + 2) * 86_400_000) })))
  console.log(`• ${SAMPLE.length} sample store reviews`)

  const list = await conn.select({ id: products.id, slug: products.slug, tag: products.tag }).from(products).where(and(isNull(products.deletedAt), eq(products.isActive, true)))
  const rows: (typeof productReviews.$inferInsert)[] = []
  for (const p of list) {
    const popular = p.tag === 'Popular'
    const n = popular ? 60 + Math.floor(rand() * 80) : 4 + Math.floor(rand() * 40)
    const bias = popular ? 0.8 : rand()
    for (let i = 0; i < n; i++) {
      const daysAgo = rand() * 120
      rows.push({
        productId: p.id,
        rating: rating(bias),
        comment: rand() < 0.35 ? pick(COMMENTS) : null,
        authorName: `${pick(NAMES)} ${String.fromCharCode(65 + Math.floor(rand() * 26))}.`,
        isDemo: true,
        createdAt: new Date(Date.now() - daysAgo * 86_400_000),
      })
    }
  }
  for (let i = 0; i < rows.length; i += 1000) await conn.insert(productReviews).values(rows.slice(i, i + 1000))
  console.log(`✓ ${rows.length} DEMO ratings across ${list.length} products (development only — hidden in production)`)
}

main()
  .catch((err) => {
    console.error('✗ failed:', err)
    process.exitCode = 1
  })
  .finally(() => closeDb())
