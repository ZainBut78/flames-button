'use client'

import { AnimatePresence, motion } from 'motion/react'
import { AnimatedPrice } from './animated-number'
import { useCart } from './cart-provider'

export function CartBar() {
  const { count, total, open, isOpen } = useCart()

  return (
    <AnimatePresence>
      {count > 0 && !isOpen && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={open}
            className="mx-auto flex w-full max-w-lg items-center justify-between rounded-full bg-primary px-6 py-4 text-primary-foreground shadow-2xl shadow-primary/40"
          >
            <span className="font-semibold uppercase tracking-wide">Checkout · {count} {count === 1 ? 'item' : 'items'}</span>
            <AnimatedPrice value={total} className="font-display text-xl" />
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
