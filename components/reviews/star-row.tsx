import { Star } from 'lucide-react'

/** Read-only row of five stars (filled up to `value`, rounded). */
export function StarRow({ value, size = 'size-4', className = '' }: { value: number; size?: string; className?: string }) {
  return (
    <span className={`inline-flex text-gold ${className}`} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={size} fill={s <= Math.round(value) ? 'currentColor' : 'none'} aria-hidden="true" />
      ))}
    </span>
  )
}
