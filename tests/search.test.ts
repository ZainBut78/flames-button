import { describe, expect, it } from 'vitest'
import { buildIndex, highlightParts, norm, search } from '@/lib/search'

const names = [
  ['12" Margherita Pizza', 'Pizzas'],
  ['12" Pepperoni Feast Pizza', 'Pizzas'],
  ['12" Chicken & Mushroom Pizza', 'Pizzas'],
  ['Large Donner Kebab', 'Kebabs'],
  ['Medium Chicken Tikka (Breast) Kebab', 'Kebabs'],
  ['Spicy Dip Burger', 'Must Try'],
  ['Half Pounder Cheeseburger', 'Burgers'],
  ['Large Fries', 'Extras'],
  ['Large Cheesy Fries', 'Extras'],
  ['Chicken Biriyani', 'Biryani'],
  ['Garlic Dip', 'Dips'],
  ['Hot Chilli Dip', 'Dips'],
  ['0.33l Coca-Cola', 'Drinks'],
  ['Strawberry Milkshake', 'Drinks'],
  ['6 Spicy Wings', 'Extras'],
].map(([name, category]) => ({ item: { name, description: '', rating: null as null }, category }))

const index = buildIndex(names)
const find = (q: string, limit = 20) => search(index, q, limit).results.map((r) => r.name)

describe('norm', () => {
  it('strips quotes, ampersands and punctuation', () => {
    expect(norm('12" Chicken & Mushroom Pizza')).toBe('12 chicken and mushroom pizza')
    expect(norm("Ben & Jerry's")).toBe('ben and jerrys')
    expect(norm('0.33l Coca-Cola')).toBe('0 33l coca cola')
  })
})

describe('search', () => {
  it('matches the start of words as you type', () => {
    expect(find('piz')).toHaveLength(3)
    expect(find('kab').every((n) => /kebab/i.test(n))).toBe(true)
    expect(find('marg')[0]).toBe('12" Margherita Pizza')
  })

  it('needs every typed word to match', () => {
    expect(find('chicken pizza')).toEqual(['12" Chicken & Mushroom Pizza'])
    expect(find('large fries')[0]).toBe('Large Fries')
    expect(find('zzz')).toEqual([])
  })

  it('understands UK spellings and synonyms', () => {
    expect(find('doner')).toContain('Large Donner Kebab')
    expect(find('chips')).toEqual(expect.arrayContaining(['Large Fries', 'Large Cheesy Fries']))
    expect(find('biryani')).toContain('Chicken Biriyani')
    expect(find('souce')).toEqual(expect.arrayContaining(['Garlic Dip', 'Hot Chilli Dip']))
    expect(find('coke')).toContain('0.33l Coca-Cola')
    expect(find('shake')).toContain('Strawberry Milkshake')
  })

  it('forgives small typos on longer words', () => {
    expect(find('chiken')).toContain('Medium Chicken Tikka (Breast) Kebab')
    expect(find('margarita')).toContain('12" Margherita Pizza')
    expect(find('burgar')).toEqual(expect.arrayContaining(['Spicy Dip Burger']))
    expect(find('pepperonni')).toContain('12" Pepperoni Feast Pizza')
  })

  it('does not match random short typos', () => {
    expect(find('xq')).toEqual([])
    expect(find('pzza')).toHaveLength(3) // 4 letters, 1 edit: still pizza
  })

  it('also finds by number (pizza size)', () => {
    expect(find('12 pizza')).toHaveLength(3)
  })

  it('ranks a name starting with the query first and respects the limit', () => {
    expect(find('large')[0]).toMatch(/^Large/)
    expect(search(index, 'a', 3).results).toHaveLength(3)
    expect(search(index, 'pizza').total).toBe(3)
  })

  it('empty query returns nothing', () => {
    expect(search(index, '   ').results).toEqual([])
  })
})

describe('highlightParts', () => {
  it('marks matching pieces', () => {
    expect(highlightParts('Chicken Pizza', 'chick')).toEqual([
      { text: 'Chick', match: true },
      { text: 'en Pizza', match: false },
    ])
  })
  it('returns plain text when nothing to mark', () => {
    expect(highlightParts('Fries', '')).toEqual([{ text: 'Fries', match: false }])
  })
})
