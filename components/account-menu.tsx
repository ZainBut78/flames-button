'use client'

import { motion } from 'motion/react'
import { LogOut, MailWarning, Package, User } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { authClient } from '@/lib/auth-client'

/** Header account button: "Sign in" when signed out, an avatar with a small menu when signed in. */
export function AccountMenu() {
  const { data, isPending } = authClient.useSession()
  const [open, setOpen] = useState(false)
  const [resent, setResent] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (isPending) return <div aria-hidden="true" className="skeleton size-10 shrink-0 rounded-full sm:size-11" />

  if (!data) {
    return (
      <Link href="/sign-in" className="flex size-10 shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-secondary/60 text-sm font-semibold transition-colors hover:border-primary hover:bg-secondary sm:h-11 sm:w-auto sm:px-4">
        <User className="size-5" aria-hidden="true" />
        <span className="hidden sm:inline">Sign in</span>
        <span className="sr-only sm:hidden">Sign in</span>
      </Link>
    )
  }

  const { name, email, emailVerified } = data.user
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-gold font-display text-xl text-background shadow-lg transition-transform hover:scale-105 sm:size-11"
      >
        {name.trim()[0]?.toUpperCase() ?? '?'}
        <span className="sr-only">Account menu for {name}</span>
      </button>
      {open && (
        <motion.div
          role="menu"
          initial={{ opacity: 0, y: -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.14 }}
          className="absolute top-full right-0 z-50 mt-2 w-72 rounded-2xl border border-border bg-card p-2 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.9)]"
        >
          <div className="px-3 py-2.5">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted-foreground">{email}</p>
          </div>
          {!emailVerified && (
            <div className="mx-1 mb-1 rounded-xl border border-gold/30 bg-gold/10 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-gold">
                <MailWarning className="size-4" aria-hidden="true" /> Confirm your email
              </p>
              <p className="mt-1 text-foreground/75">We sent a link to {email}.</p>
              <button
                type="button"
                disabled={resent}
                onClick={async () => {
                  await authClient.sendVerificationEmail({ email, callbackURL: '/' })
                  setResent(true)
                }}
                className="mt-1.5 font-semibold text-primary underline-offset-2 hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                {resent ? 'Sent — check your inbox' : 'Send it again'}
              </button>
            </div>
          )}
          <Link href="/account" role="menuitem" onClick={() => setOpen(false)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-secondary">
            <Package className="size-4" aria-hidden="true" />
            My orders &amp; details
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false)
              await authClient.signOut()
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-secondary"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </button>
        </motion.div>
      )}
    </div>
  )
}
