'use client'

import { createContext, useContext } from 'react'
import type { MenuCategoryView } from '@/lib/menu'

/** The whole menu, passed to the client ONCE and shared by the menu, the search and the category navigation. */
const Ctx = createContext<MenuCategoryView[]>([])

export function MenuDataProvider({ categories, children }: { categories: MenuCategoryView[]; children: React.ReactNode }) {
  return <Ctx.Provider value={categories}>{children}</Ctx.Provider>
}

export const useMenuData = () => useContext(Ctx)
