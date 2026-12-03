'use client'

import { AnimatePresence, motion } from 'motion/react'
import { ChefHat, ExternalLink, History, LayoutDashboard, LogOut, Mail, Menu as MenuIcon, MessageSquareHeart, PackageCheck, ScrollText, ShieldAlert, Store, UtensilsCrossed, Users, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import type { Permission } from '@/server/auth/permissions'
import { api, useApi } from './api'
import { AdminProviders, Badge, Button, Spinner, Switch, cn, useRun } from './ui'

type AdminBranch = { id: number; slug: string; name: string; isActive: boolean; acceptingOrders: boolean }
type Me = { user: { id: string; name: string; email: string; role: 'staff' | 'manager' | 'admin' }; permissions: Permission[]; branches: AdminBranch[] }

type Ctx = {
  me: Me
  can: (p: Permission) => boolean
  branchId: number | null
  branch: AdminBranch | null
  setBranchId: (id: number) => void
  reloadMe: () => void
  /** live count of orders waiting to be accepted (for badges / sound) */
  newOrders: number
}
const AdminCtx = createContext<Ctx | null>(null)
export const useAdmin = () => {
  const c = useContext(AdminCtx)
  if (!c) throw new Error('useAdmin outside AdminShell')
  return c
}

type NavItem = { href: string; label: string; icon: typeof ChefHat; perm: Permission; exact?: boolean; group: string }
const NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, perm: 'reports:view', exact: true, group: 'Operations' },
  { href: '/admin/orders', label: 'Live orders', icon: ChefHat, perm: 'orders:view_branch', exact: true, group: 'Operations' },
  { href: '/admin/orders/history', label: 'Order history', icon: History, perm: 'orders:view_branch', group: 'Operations' },
  { href: '/admin/menu', label: 'Menu', icon: UtensilsCrossed, perm: 'menu:edit', group: 'Catalogue' },
  { href: '/admin/availability', label: 'Sold out', icon: PackageCheck, perm: 'menu:toggle_availability', group: 'Catalogue' },
  { href: '/admin/branches', label: 'Branch settings', icon: Store, perm: 'branches:edit', group: 'Business' },
  { href: '/admin/reviews', label: 'Reviews', icon: MessageSquareHeart, perm: 'menu:edit', group: 'Business' },
  { href: '/admin/users', label: 'Team & customers', icon: Users, perm: 'users:manage', group: 'Admin' },
  { href: '/admin/emails', label: 'Email log', icon: Mail, perm: 'emails:manage', group: 'Admin' },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText, perm: 'audit:view', group: 'Admin' },
]

const ROLE_TONE = { staff: 'blue', manager: 'violet', admin: 'gold' } as const

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { data: me, error, reload } = useApi<Me>('/api/admin/me')

  useEffect(() => {
    if (error?.status === 401) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`)
  }, [error, router, pathname])

  // Staff don't have the dashboard — send them to the kitchen board.
  useEffect(() => {
    if (me && pathname === '/admin' && !me.permissions.includes('reports:view')) router.replace('/admin/orders')
  }, [me, pathname, router])

  if (error?.status === 403 || (error && error.status !== 401)) return <NoAccess message={error.message} />
  if (!me) return <FullScreenSpinner />

  return (
    <AdminProviders>
      <ShellInner me={me} reloadMe={reload}>
        {children}
      </ShellInner>
    </AdminProviders>
  )
}

function FullScreenSpinner() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background">
      <Spinner className="size-8" />
    </div>
  )
}

function NoAccess({ message }: { message: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background p-6">
      <div className="max-w-md text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary/15 text-primary">
          <ShieldAlert className="size-8" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-4xl uppercase">No access</h1>
        <p className="mt-2 text-muted-foreground">{message || 'Your account can’t use the admin area.'} If you should have access, ask an admin to give you a staff role.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/" className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
            Back to the site
          </Link>
          <button type="button" onClick={async () => { await authClient.signOut(); window.location.href = '/sign-in?next=%2Fadmin' }} className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold hover:bg-secondary">
            Sign in as someone else
          </button>
        </div>
      </div>
    </div>
  )
}

function ShellInner({ me, reloadMe, children }: { me: Me; reloadMe: () => void; children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const run = useRun()
  const [navOpen, setNavOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const userBox = useRef<HTMLDivElement>(null)

  const can = useCallback((p: Permission) => me.permissions.includes(p), [me.permissions])

  // Selected branch (remembered per browser).
  const [branchId, setBranchState] = useState<number | null>(null)
  useEffect(() => {
    const saved = Number(localStorage.getItem('fb-admin-branch'))
    const pick = me.branches.find((b) => b.id === saved) ?? me.branches[0] ?? null
    setBranchState(pick?.id ?? null)
  }, [me.branches])
  const setBranchId = useCallback((id: number) => {
    setBranchState(id)
    try {
      localStorage.setItem('fb-admin-branch', String(id))
    } catch {}
  }, [])
  const branch = me.branches.find((b) => b.id === branchId) ?? null

  // How many orders are waiting for the kitchen (badge + tab title).
  const { data: waiting } = useApi<{ orders: unknown[] }>(branchId && can('orders:view_branch') ? `/api/admin/orders?branchId=${branchId}&status=placed&limit=50` : null, { refreshMs: 15000 })
  const newOrders = waiting?.orders.length ?? 0
  const { data: pendingReviews } = useApi<{ pendingCount: number }>(can('menu:edit') ? '/api/admin/store-reviews?status=pending&limit=1' : null, { refreshMs: 60000 })

  useEffect(() => {
    document.title = `${newOrders > 0 ? `(${newOrders}) ` : ''}Admin · Flames Burton`
  }, [newOrders])

  useEffect(() => setNavOpen(false), [pathname])
  useEffect(() => {
    if (!userOpen) return
    const onDown = (e: MouseEvent) => {
      if (userBox.current && !userBox.current.contains(e.target as Node)) setUserOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [userOpen])

  const value = useMemo<Ctx>(() => ({ me, can, branchId, branch, setBranchId, reloadMe, newOrders }), [me, can, branchId, branch, setBranchId, reloadMe, newOrders])
  const items = NAV.filter((n) => can(n.perm))
  const groups = [...new Set(items.map((i) => i.group))]
  const isActive = (n: NavItem) => (n.exact ? pathname === n.href : pathname.startsWith(n.href))
  const current = items.find(isActive)

  const sidebar = (
    <nav aria-label="Admin" className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-5">
        <span className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg text-primary-foreground">FB</span>
        <div className="leading-none">
          <p className="font-display text-xl tracking-wide">FLAMES BURTON</p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.25em] text-gold">Admin</p>
        </div>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {groups.map((g) => (
          <div key={g}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{g}</p>
            <ul className="space-y-0.5">
              {items.filter((i) => i.group === g).map((n) => {
                const active = isActive(n)
                const badge = n.href === '/admin/orders' ? newOrders : n.href === '/admin/reviews' ? (pendingReviews?.pendingCount ?? 0) : 0
                return (
                  <li key={n.href}>
                    <Link href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors', active ? 'text-foreground' : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground')}>
                      {active && <motion.span layoutId="admin-nav-pill" className="absolute inset-0 rounded-xl bg-secondary ring-1 ring-border" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                      <n.icon className={cn('relative size-[18px]', active && 'text-gold')} aria-hidden="true" />
                      <span className="relative flex-1">{n.label}</span>
                      {badge > 0 && <span className="relative rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground tabular-nums">{badge}</span>}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="shrink-0 border-t border-border p-3">
        <Link href="/" target="_blank" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground">
          <ExternalLink className="size-[18px]" aria-hidden="true" />
          View website
        </Link>
      </div>
    </nav>
  )

  return (
    <AdminCtx.Provider value={value}>
      <div className="min-h-dvh bg-background">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-border bg-card/60 backdrop-blur lg:block">{sidebar}</aside>

        <AnimatePresence>
          {navOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              <motion.div className="absolute inset-0 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setNavOpen(false)} />
              <motion.aside className="absolute inset-y-0 left-0 w-72 border-r border-border bg-card" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 360, damping: 38 }}>
                <button type="button" onClick={() => setNavOpen(false)} className="absolute top-4 right-3 z-10 grid size-9 place-items-center rounded-lg hover:bg-secondary" aria-label="Close menu">
                  <X className="size-5" aria-hidden="true" />
                </button>
                {sidebar}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        <div className="lg:pl-64">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur-md md:px-6">
            <button type="button" onClick={() => setNavOpen(true)} className="grid size-10 place-items-center rounded-lg hover:bg-secondary lg:hidden" aria-label="Open menu">
              <MenuIcon className="size-5" aria-hidden="true" />
            </button>
            <p className="hidden text-sm font-semibold text-muted-foreground sm:block">{current?.label ?? 'Admin'}</p>

            <div className="ml-auto flex items-center gap-2 md:gap-3">
              {me.branches.length > 1 && (
                <select value={branchId ?? ''} onChange={(e) => setBranchId(Number(e.target.value))} aria-label="Branch" className="h-10 max-w-44 rounded-xl border border-border bg-secondary/50 px-3 text-sm font-semibold outline-none focus:border-primary">
                  {me.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
              {branch && can('branches:pause') && (
                <div className="flex items-center gap-2.5 rounded-xl border border-border bg-secondary/40 py-1.5 pr-3 pl-3.5" title="Turn off to stop new online orders (for example when the kitchen is overwhelmed)">
                  <span className={cn('size-2 rounded-full', branch.acceptingOrders ? 'bg-emerald-400' : 'bg-primary')} />
                  <span className="hidden text-sm font-semibold sm:inline">{branch.acceptingOrders ? 'Taking orders' : 'Paused'}</span>
                  <Switch
                    size="sm"
                    checked={branch.acceptingOrders}
                    label="Taking online orders"
                    onChange={async (v) => {
                      await run(() => api(`/api/admin/branches/${branch.id}/accepting`, { method: 'PATCH', body: { acceptingOrders: v } }), v ? 'Taking orders again' : 'Online orders paused')
                      reloadMe()
                    }}
                  />
                </div>
              )}
              <div ref={userBox} className="relative">
                <button type="button" onClick={() => setUserOpen((o) => !o)} aria-expanded={userOpen} className="flex items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 transition-colors hover:bg-secondary">
                  <span className="grid size-9 place-items-center rounded-full bg-gold font-display text-lg text-background">{me.user.name.trim()[0]?.toUpperCase()}</span>
                  <span className="hidden text-left leading-tight md:block">
                    <span className="block text-sm font-semibold">{me.user.name}</span>
                    <span className="block text-xs text-muted-foreground capitalize">{me.user.role}</span>
                  </span>
                </button>
                {userOpen && (
                  <div className="absolute top-full right-0 mt-2 w-64 rounded-2xl border border-border bg-card p-2 shadow-2xl">
                    <div className="px-3 py-2.5">
                      <p className="truncate font-semibold">{me.user.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{me.user.email}</p>
                      <Badge tone={ROLE_TONE[me.user.role]} className="mt-2 capitalize">
                        {me.user.role}
                      </Badge>
                    </div>
                    <Button variant="ghost" className="w-full justify-start" icon={LogOut} onClick={async () => { await authClient.signOut(); router.replace('/sign-in') }}>
                      Sign out
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-[1500px] p-4 md:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </AdminCtx.Provider>
  )
}
