import type { MenuItem } from './menu'

/**
 * Instant menu search — pure and synchronous, so it runs on every keystroke
 * for the whole menu (256 items) in well under a millisecond.
 *
 * - every word typed must match (so "chicken pizza" finds chicken pizzas),
 * - words match at the START of a word first ("kab" → kebab), then anywhere,
 * - UK takeaway spellings and synonyms are understood (doner/donner, chips/fries, souce/sauce),
 * - small typos still match ("chiken", "margarita", "burgar").
 */

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/["'’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** typed word → other words that mean the same on this menu */
const SYNONYMS: Record<string, string[]> = {
  doner: ['donner'],
  donor: ['donner'],
  gyros: ['donner'],
  shawarma: ['donner', 'wrap'],
  kabab: ['kebab'],
  kebap: ['kebab'],
  kabob: ['kebab'],
  biryani: ['biriyani'],
  biriani: ['biriyani'],
  chips: ['fries'],
  chip: ['fries'],
  souce: ['sauce', 'dip'],
  sauce: ['dip'],
  sauces: ['dip'],
  coke: ['coca'],
  cola: ['coca', 'pepsi'],
  soda: ['pepsi', 'coca', 'fanta', 'tango', '7up'],
  pop: ['pepsi', 'coca', 'fanta'],
  juice: ['rubicon'],
  fizzy: ['pepsi', 'coca', 'fanta', '7up', 'tango'],
  shake: ['milkshake'],
  icecream: ['ice', 'cream'],
  veg: ['vegetarian', 'veggie'],
  veggie: ['vegetarian'],
  vegetarian: ['veggie'],
  nan: ['naan'],
  wings: ['wing'],
  nuggets: ['nugget'],
  burgar: ['burger'],
  hamburger: ['burger'],
  cheeseburger: ['cheese', 'burger'],
  fillet: ['fillet', 'steak'],
  tikka: ['tikka'],
  pizzas: ['pizza'],
  bbq: ['barbecue', 'bbq'],
  barbecue: ['bbq'],
  kids: ['kids'],
  deal: ['deal', 'offer', 'meal'],
  offers: ['offer', 'deal'],
  cake: ['cake', 'cheesecake'],
  dessert: ['cake', 'ice', 'cream'],
  sweet: ['cake', 'ice', 'cream'],
}

/** Edit distance, capped: returns > max as soon as it can prove it. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      rowMin = Math.min(rowMin, cur[j])
    }
    if (rowMin > max) return false
    prev = cur
  }
  return prev[b.length] <= max
}

export type SearchEntry<T = MenuItem> = {
  item: T
  name: string
  words: string[]
  haystack: string
  /** category name, searched at lower weight */
  category: string
  popularity: number
}

export function buildIndex<T extends Pick<MenuItem, 'name' | 'description' | 'rating'>>(items: { item: T; category: string }[]): SearchEntry<T>[] {
  return items.map(({ item, category }) => {
    const name = norm(item.name)
    const cat = norm(category)
    return {
      item,
      name,
      words: name.split(' ').filter(Boolean),
      haystack: `${name} ${cat} ${norm(item.description ?? '')}`,
      category: cat,
      popularity: (item.rating?.avg ?? 0) * Math.log2(2 + (item.rating?.count ?? 0)),
    }
  })
}

export const queryTokens = (q: string) => norm(q).split(' ').filter(Boolean)

/** Score one typed word against one item. 0 = no match. */
function scoreToken(token: string, e: SearchEntry<unknown>): number {
  const alts = [token, ...(SYNONYMS[token] ?? [])]
  let best = 0
  for (const t of alts) {
    if (e.words.some((w) => w === t)) best = Math.max(best, 10)
    else if (e.words.some((w) => w.startsWith(t))) best = Math.max(best, 8)
    else if (e.name.includes(t)) best = Math.max(best, 5)
    else if (e.category.split(' ').some((w) => w.startsWith(t))) best = Math.max(best, 4)
    else if (t.length >= 3 && e.haystack.includes(t)) best = Math.max(best, 2)
  }
  if (best) return best
  // Typos: only for longer words, compare against the start of each word.
  if (token.length >= 4) {
    const max = token.length >= 8 ? 2 : 1
    for (const w of e.words) {
      if (w.length < 3) continue
      if (within(token, w.slice(0, Math.min(w.length, token.length + max)), max) || within(token, w, max)) return 1.5
    }
  }
  return 0
}

export function search<T>(index: SearchEntry<T>[], query: string, limit = 8): { results: T[]; total: number } {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return { results: [], total: 0 }
  const scored: { entry: SearchEntry<T>; score: number }[] = []
  for (const entry of index) {
    let sum = 0
    let ok = true
    for (const t of tokens) {
      const s = scoreToken(t, entry)
      if (!s) {
        ok = false
        break
      }
      sum += s
    }
    if (!ok) continue
    // Whole query at the very start of the name is the best possible hit.
    if (entry.name.startsWith(tokens.join(' '))) sum += 6
    scored.push({ entry, score: sum + Math.min(entry.popularity, 6) * 0.15 })
  }
  scored.sort((a, b) => b.score - a.score || a.entry.name.length - b.entry.name.length || a.entry.name.localeCompare(b.entry.name))
  return { total: scored.length, results: scored.slice(0, limit).map((s) => s.entry.item) }
}

/** Split text into [plain, match, plain, match…] pieces for bold highlighting. */
export function highlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const tokens = [...new Set(queryTokens(query).flatMap((t) => [t, ...(SYNONYMS[t] ?? [])]))].filter((t) => t.length >= 2).sort((a, b) => b.length - a.length)
  if (tokens.length === 0) return [{ text, match: false }]
  const re = new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig')
  return text
    .split(re)
    .filter(Boolean)
    .map((part) => ({ text: part, match: re.test(part) && ((re.lastIndex = 0), true) }))
}
