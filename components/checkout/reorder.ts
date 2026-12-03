'use client'

import { useCallback } from 'react'
import { lineKey, type ChosenOption, type MenuItem } from '@/lib/menu'
import { useCart } from '../cart/cart-provider'
import { useMenuData } from '../menu/menu-data'

type OrderLine = { productId: number | null; quantity: number; modifiers: { modifierId: number | null; groupName: string; modifierName: string; priceDeltaPence: number }[] }

/** "Order again": put a past order's dishes back in the basket (skipping anything no longer on the menu). */
export function useReorder() {
  const categories = useMenuData()
  const { add, setQty, open } = useCart()

  return useCallback(
    (items: OrderLine[]) => {
      const byProduct = new Map<number, MenuItem>(categories.flatMap((c) => c.items).map((i) => [i.productId, i]))
      let added = 0
      let skipped = 0
      for (const line of items) {
        const item = line.productId ? byProduct.get(line.productId) : undefined
        if (!item || !item.isAvailable) {
          skipped++
          continue
        }
        // Rebuild the options from the live menu, so prices are today's prices.
        const options: ChosenOption[] = []
        for (const m of line.modifiers) {
          const choice = item.groups?.flatMap((g) => g.choices.map((c) => ({ g, c }))).find((x) => x.c.id === m.modifierId)
          if (choice) options.push({ id: choice.c.id, group: choice.g.name, name: choice.c.name, deltaPence: choice.c.deltaPence })
        }
        const missingRequired = item.groups?.some((g) => g.min > options.filter((o) => g.choices.some((c) => c.id === o.id)).length)
        if (missingRequired) {
          skipped++
          continue
        }
        add(item, null, options)
        setQty(lineKey(item.id, options), line.quantity)
        added++
      }
      if (added) open()
      return { added, skipped }
    },
    [categories, add, setQty, open],
  )
}
