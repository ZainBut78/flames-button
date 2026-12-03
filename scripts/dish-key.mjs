// A "dish" is a menu item without its size/count, so 9"/12"/14" of the same pizza,
// or Medium/Large of the same kebab, share one photo — but different dishes never do.
export function dishKey(name) {
  return name
    .replace(/^\d{1,2}"\s+/, '') // 9" Margherita Pizza
    .replace(/^(Quarter|Half)\s+Pounder\s+/i, '') // Quarter Pounder Chicken Burger
    .replace(/^(Regular|Medium|Large|Meal)\s+/i, (m) => (/^meal/i.test(m) ? 'Meal ' : '')) // Large Donner
    .replace(/^\d+\s+(Pieces?\s+)?/i, '') // 10 Chicken Nuggets, 06 Pieces Mozzarella Sticks
    .replace(/^Meal\s+\d+\s+Pieces?\s+/i, 'Meal ') // "Meal 2 Pieces Chicken"
    .replace(/\bDoner\b/g, 'Donner')
    .replace(/^Donner$/, 'Donner Kebab') // "Large Donner" is the same dish as "Medium Donner Kebab"
    .replace(/^Masalafish$/i, 'Masala Fish')
    .replace(/\s+/g, ' ')
    .trim()
}

export const dishSlug = (name) =>
  dishKey(name)
    .toLowerCase()
    .replace(/["'’()]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
