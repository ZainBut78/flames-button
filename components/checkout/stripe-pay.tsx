'use client'

import { Loader2, Lock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/* Minimal typings for the parts of Stripe.js we use (loaded from js.stripe.com). */
type StripeElements = { create: (type: 'payment', opts?: Record<string, unknown>) => { mount: (el: HTMLElement) => void; destroy: () => void } }
type StripeJs = {
  elements: (opts: { clientSecret: string; appearance?: Record<string, unknown> }) => StripeElements
  confirmPayment: (opts: { elements: StripeElements; confirmParams: { return_url: string }; redirect?: 'if_required' }) => Promise<{ error?: { message?: string }; paymentIntent?: { status: string } }>
}
declare global {
  interface Window {
    Stripe?: (key: string) => StripeJs
  }
}

let loading: Promise<void> | null = null
function loadStripeScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.Stripe) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://js.stripe.com/v3/'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      loading = null
      reject(new Error('Could not load the secure payment form. Check your connection and try again.'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** Stripe's own Payment Element (cards, Apple Pay, Google Pay). Card details never touch our server. */
export function StripePay({ clientSecret, publishableKey, returnUrl, label, onPaid }: { clientSecret: string; publishableKey: string; returnUrl: string; label: string; onPaid: () => void }) {
  const mountRef = useRef<HTMLDivElement>(null)
  const stripeRef = useRef<StripeJs | null>(null)
  const elementsRef = useRef<StripeElements | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let element: { destroy: () => void } | null = null
    loadStripeScript()
      .then(() => {
        if (cancelled || !mountRef.current || !window.Stripe) return
        const stripe = window.Stripe(publishableKey)
        const elements = stripe.elements({
          clientSecret,
          appearance: { theme: 'night', variables: { colorPrimary: '#e3262f', colorBackground: '#21130d', colorText: '#fff4e6', borderRadius: '12px', fontFamily: 'Inter, system-ui, sans-serif' } },
        })
        const pe = elements.create('payment', { layout: 'tabs' })
        pe.mount(mountRef.current)
        stripeRef.current = stripe
        elementsRef.current = elements
        element = pe
        setReady(true)
      })
      .catch((e: Error) => setError(e.message))
    return () => {
      cancelled = true
      element?.destroy()
    }
  }, [clientSecret, publishableKey])

  const pay = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stripeRef.current || !elementsRef.current) return
    setBusy(true)
    setError(null)
    const { error, paymentIntent } = await stripeRef.current.confirmPayment({ elements: elementsRef.current, confirmParams: { return_url: returnUrl }, redirect: 'if_required' })
    if (error) {
      setError(error.message ?? 'Your payment did not go through. Please try another card.')
      setBusy(false)
      return
    }
    if (paymentIntent?.status === 'succeeded' || paymentIntent?.status === 'processing') onPaid()
    setBusy(false)
  }

  return (
    <form onSubmit={pay} className="space-y-4">
      <div ref={mountRef} className="min-h-24 rounded-2xl bg-card" />
      {!ready && !error && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading secure payment form…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
          {error}
        </p>
      )}
      <button type="submit" disabled={!ready || busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30 disabled:opacity-60">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Lock className="size-4" aria-hidden="true" />}
        {label}
      </button>
      <p className="text-center text-xs text-muted-foreground">Payments are handled securely by Stripe. We never see your card number.</p>
    </form>
  )
}
