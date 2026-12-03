'use client'

import { motion, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { useEffect } from 'react'
import { formatPrice } from '@/lib/menu'

export function AnimatedPrice({ value, className }: { value: number; className?: string }) {
  const reduceMotion = useReducedMotion()
  const spring = useSpring(value, { stiffness: 140, damping: 22, mass: 0.6 })
  const text = useTransform(spring, (v) => formatPrice(v))

  useEffect(() => {
    if (reduceMotion) spring.jump(value)
    else spring.set(value)
  }, [value, reduceMotion, spring])

  return (
    <motion.span className={className} aria-live="polite" style={{ fontVariantNumeric: 'tabular-nums' }}>
      {text}
    </motion.span>
  )
}
