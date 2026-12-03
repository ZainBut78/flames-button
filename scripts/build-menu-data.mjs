// Turns the raw scrape of the old Foodhub site into clean seed data:
//   server/db/data/menu.json  (categories → products, prices in pence)
//   public/menu/<slug>.<ext>   (the product photos that exist)
//
// Usage: node ./scripts/build-menu-data.mjs "<path to flame_output_bs4>"
// Re-run whenever a fresh scrape arrives, then `corepack pnpm db:seed`.
import fs from 'node:fs'
import path from 'node:path'
import { dishSlug } from './dish-key.mjs'

const scrapeDir = process.argv[2] ?? 'flameburtton data scraping/flame_output_bs4'
const raw = JSON.parse(fs.readFileSync(path.join(scrapeDir, 'menu.json'), 'utf8'))
const outJson = 'server/db/data/menu.json'
const outImages = 'public/menu'

// Display order on the site (the old site's order, with the strongest sellers first).
// `source` is the category name in the scrape.
const CATEGORIES = [
  { source: 'MUST TRY', slug: 'must-try', name: 'Must Try' },
  { source: 'Burgers', slug: 'burgers', name: 'Burgers' },
  { source: 'Pizzas With 2 Pounds Off Until Sunday', slug: 'pizzas', name: 'Pizzas' },
  { source: 'Pizza Deal', slug: 'pizza-deals', name: 'Pizza Deals' },
  { source: 'Kebabs', slug: 'kebabs', name: 'Kebabs' },
  { source: 'Special Kebabs', slug: 'special-kebabs', name: 'Special Kebabs' },
  { source: 'Seekh Kebab', slug: 'seekh-kebab', name: 'Seekh Kebab' },
  { source: 'Wraps', slug: 'wraps', name: 'Wraps' },
  { source: 'Burger Specials', slug: 'burger-specials', name: 'Burger Specials' },
  { source: 'South. Fried Chicken', slug: 'southern-fried-chicken', name: 'Southern Fried Chicken' },
  { source: 'Box Meals', slug: 'box-meals', name: 'Box Meals' },
  { source: 'Special Offers', slug: 'special-offers', name: 'Special Offers' },
  { source: 'NEW - Biryani', slug: 'biryani', name: 'Biryani', tag: 'New' },
  { source: 'Masla Fish', slug: 'masala-fish', name: 'Masala Fish' },
  { source: 'Loaded Fries', slug: 'loaded-fries', name: 'Loaded Fries' },
  { source: 'Garlic Breads', slug: 'garlic-breads', name: 'Garlic Breads' },
  { source: 'Kids Meal', slug: 'kids-meals', name: 'Kids Meals' },
  { source: 'Extras', slug: 'extras', name: 'Extras' },
  { source: 'Dips', slug: 'dips', name: 'Dips' },
  { source: 'Desserts', slug: 'desserts', name: 'Desserts' },
  { source: 'Ice Cream', slug: 'ice-cream', name: 'Ice Cream' },
  { source: 'Drinks', slug: 'drinks', name: 'Drinks' },
]
/** Items in this scraped category are duplicates of items elsewhere — they become a "Popular" tag. */
const FEATURED_SOURCE = 'Recommended'

const TITLE_FIXES = {
  'Single chesse burger': 'Single Cheese Burger',
  'Quatter pounder chiken burger meal': 'Quarter Pounder Chicken Burger Meal',
}
const SMALL_WORDS = new Set(['with', 'and', 'of', 'on', 'in', 'or', 'the', 'a', 'an', 'for', 'to'])

function cleanTitle(t) {
  let s = (TITLE_FIXES[t.trim()] ?? t).trim().replace(/\s+/g, ' ')
  s = s.replace(/\b0?(\d{1,2})''/g, '$1"') // 09'' → 9"
  return s
    .split(' ')
    .map((w, i) => (/^[a-z][a-z]+$/.test(w) && (i === 0 || !SMALL_WORDS.has(w)) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
}

function cleanDescription(d) {
  return (d ?? '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\blettece\b/gi, 'lettuce')
    .trim()
    .slice(0, 500)
}

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/["'’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72)


const imagePathFor = (x) => path.join(scrapeDir, x.image_file.replace(/^flame_output_bs4[\\/]/, '').split('\\').join('/'))

// Titles listed under "Recommended" → tag + their photo if the main entry lacks one.
const featured = new Map(raw.filter((x) => x.category === FEATURED_SOURCE).map((x) => [x.title.trim(), x]))
const anyImageForTitle = new Map()
for (const x of raw) if (x.image_file && fs.existsSync(imagePathFor(x)) && !anyImageForTitle.has(x.title.trim())) anyImageForTitle.set(x.title.trim(), x)

fs.mkdirSync(outImages, { recursive: true })
// Rebuild the copied photos cleanly (the dish/ subfolder is curated separately and kept).
for (const f of fs.readdirSync(outImages, { withFileTypes: true })) if (f.isFile()) fs.rmSync(path.join(outImages, f.name))

const usedSlugs = new Set()
const unknown = [...new Set(raw.map((x) => x.category))].filter((c) => c !== FEATURED_SOURCE && !CATEGORIES.some((m) => m.source === c))
if (unknown.length) throw new Error(`Map these scraped categories first: ${unknown.join(', ')}`)

let withImage = 0
const missingImages = []
const categories = CATEGORIES.map((cat, ci) => {
  const items = raw.filter((x) => x.category === cat.source)
  const products = items.map((x, i) => {
    const name = cleanTitle(x.title)
    let slug = slugify(name)
    if (usedSlugs.has(slug)) slug = `${slug}-${cat.slug}`.slice(0, 80)
    usedSlugs.add(slug)

    const pricePence = Math.round(Number(x.price) * 100)
    if (!Number.isInteger(pricePence) || pricePence <= 0) throw new Error(`Bad price for ${x.title}: ${x.price}`)

    const imgSrc = anyImageForTitle.get(x.title.trim())
    let imageUrl = null
    if (imgSrc) {
      const ext = path.extname(imgSrc.image_file).toLowerCase().replace('.jpeg', '.jpg')
      fs.copyFileSync(imagePathFor(imgSrc), path.join(outImages, `${slug}${ext}`))
      imageUrl = `/menu/${slug}${ext}`
      withImage++
    } else {
      missingImages.push(`${cat.name} — ${name}`)
    }

    return {
      slug,
      name,
      description: cleanDescription(x.description),
      pricePence,
      imageUrl,
      tag: featured.has(x.title.trim()) ? 'Popular' : (cat.tag ?? null),
      sortOrder: i,
    }
  })
  return { slug: cat.slug, name: cat.name, sortOrder: ci, products }
})

// Second pass: items with no photo of their own get, in order,
//  1. the client photo of the same dish in another size (e.g. Medium vs Large kebab), or
//  2. that dish's own Pexels photo in public/menu/dish/<dish>.webp (see CREDITS.json there).
// Different dishes never share a photo.
const ownByDish = new Map()
for (const c of categories) for (const p of c.products) if (p.imageUrl && !ownByDish.has(dishSlug(p.name))) ownByDish.set(dishSlug(p.name), p.imageUrl)
let fromSibling = 0
let fromStock = 0
for (const cat of categories) {
  for (const p of cat.products) {
    if (p.imageUrl) continue
    const dish = dishSlug(p.name)
    if (ownByDish.has(dish)) {
      p.imageUrl = ownByDish.get(dish)
      fromSibling++
    } else if (fs.existsSync(path.join(outImages, "dish", `${dish}.webp`))) {
      p.imageUrl = `/menu/dish/${dish}.webp`
      fromStock++
    }
  }
}
missingImages.length = 0
for (const cat of categories) for (const p of cat.products) if (!p.imageUrl) missingImages.push(`${cat.name} — ${p.name}`)

const total = categories.reduce((s, c) => s + c.products.length, 0)
fs.mkdirSync(path.dirname(outJson), { recursive: true })
fs.writeFileSync(
  outJson,
  JSON.stringify({ source: 'flamesburton.co.uk (Foodhub) — scraped 2026-11-20', generatedBy: 'scripts/build-menu-data.mjs', categories }, null, 2) + '\n',
)
fs.writeFileSync('server/db/data/missing-images.txt', missingImages.join('\n') + '\n')
console.log(`✓ ${categories.length} categories, ${total} products (${raw.length - total} Recommended duplicates folded into a "Popular" tag)`)
console.log(`✓ ${withImage} own photos, ${fromSibling} same-dish (other size), ${fromStock} per-dish Pexels photos, ${missingImages.length} without`)
