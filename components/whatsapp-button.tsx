'use client'

import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { useCart } from './cart/cart-provider'

const WhatsAppLogo = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35m-5.42 7.4h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.17-3.48-8.41Z" />
  </svg>
)

/**
 * Floating "Order on WhatsApp" button. Blinks and ripples to catch the eye (still while hovered
 * or with reduced motion), and pre-fills the chat with whatever is in the basket.
 */
export function WhatsAppButton({ number }: { number: string }) {
  const { lines, total, count } = useCart()
  const [hint, setHint] = useState(false)

  // Show the little label once, a few seconds after load.
  useEffect(() => {
    const on = window.setTimeout(() => setHint(true), 3000)
    const off = window.setTimeout(() => setHint(false), 9500)
    return () => {
      window.clearTimeout(on)
      window.clearTimeout(off)
    }
  }, [])

  const text =
    lines.length > 0
      ? `Hi Flames Burton! I'd like to order:\n${lines.map((l) => `${l.qty} × ${l.item.name}${l.options.length ? ` (${l.options.map((o) => o.name).join(', ')})` : ''}`).join('\n')}\nTotal: ${formatPrice(total)}`
      : "Hi Flames Burton! I'd like to place an order."
  const href = `https://wa.me/${number}?text=${encodeURIComponent(text)}`

  return (
    <div className={`fixed right-4 z-40 flex items-center gap-3 transition-[bottom] duration-300 md:right-6 md:bottom-6 ${count > 0 ? 'bottom-24' : 'bottom-5'}`}>
      <AnimatePresence>
        {hint && (
          <motion.span
            initial={{ opacity: 0, x: 12, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 12 }}
            className="hidden rounded-full bg-card px-4 py-2 text-sm font-semibold shadow-xl ring-1 ring-border sm:block"
          >
            Order on WhatsApp
          </motion.span>
        )}
      </AnimatePresence>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onMouseEnter={() => setHint(true)}
        onMouseLeave={() => setHint(false)}
        className="wa-btn relative grid size-14 place-items-center rounded-full bg-[#25D366] text-white shadow-[0_10px_30px_-5px_rgba(37,211,102,0.65)] transition-transform hover:scale-110"
      >
        <span aria-hidden="true" className="wa-ring absolute inset-0 rounded-full bg-[#25D366]" />
        <span aria-hidden="true" className="wa-ring wa-ring-2 absolute inset-0 rounded-full bg-[#25D366]" />
        <WhatsAppLogo className="relative size-8" />
        <span className="sr-only">Order on WhatsApp{count > 0 ? ' — your basket will be added to the message' : ''}</span>
      </a>
    </div>
  )
}
