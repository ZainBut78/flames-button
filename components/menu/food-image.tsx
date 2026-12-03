import {
  Baby,
  Beef,
  CakeSlice,
  CupSoda,
  Droplet,
  Drumstick,
  Fish,
  Flame,
  Gift,
  Hamburger,
  IceCreamCone,
  Package,
  Pizza,
  Popcorn,
  Sandwich,
  Soup,
  UtensilsCrossed,
  Wheat,
  type LucideIcon,
} from 'lucide-react'
import Image from 'next/image'
import type { Ref } from 'react'

const ICONS: Record<string, LucideIcon> = {
  'must-try': Flame,
  burgers: Hamburger,
  'burger-specials': Hamburger,
  pizzas: Pizza,
  'pizza-deals': Pizza,
  kebabs: Beef,
  'special-kebabs': Beef,
  'seekh-kebab': Beef,
  wraps: Sandwich,
  'southern-fried-chicken': Drumstick,
  'box-meals': Package,
  'special-offers': Gift,
  biryani: Soup,
  'masala-fish': Fish,
  'loaded-fries': Popcorn,
  'garlic-breads': Wheat,
  'kids-meals': Baby,
  extras: Popcorn,
  dips: Droplet,
  desserts: CakeSlice,
  'ice-cream': IceCreamCone,
  drinks: CupSoda,
}

export const categoryIcon = (slug: string): LucideIcon => ICONS[slug] ?? UtensilsCrossed

// Warm, on-brand gradient pairs; a category always gets the same one.
const TINTS = [
  ['#3a1a10', '#7a2414'],
  ['#2c1a12', '#8a3b12'],
  ['#3b120f', '#a3241c'],
  ['#2a170c', '#6e4a10'],
  ['#331511', '#7d2a2a'],
]
const tintFor = (key: string) => TINTS[[...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]

/** A product photo, or — when there isn't one yet — a designed card with the category's icon. */
export function FoodImage({
  src,
  alt,
  category,
  name,
  sizes,
  className = '',
  imgRef,
}: {
  src: string | null
  alt: string
  category: string
  name: string
  sizes: string
  className?: string
  imgRef?: Ref<HTMLImageElement>
}) {
  if (src) {
    return (
      <>
        {/* Skeleton shimmer behind the photo — the photo covers it as soon as it loads (no JS needed). */}
        <div aria-hidden="true" className="skeleton absolute inset-0" />
        <Image
        ref={imgRef}
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        draggable={false}
        className={`object-cover transition-[filter] duration-500 group-hover:saturate-[1.15] ${className}`}
        />
      </>
    )
  }
  const Icon = ICONS[category] ?? UtensilsCrossed
  const [from, to] = tintFor(category)
  const size = /^(\d{1,2})"/.exec(name)?.[1] // pizzas: 9" / 12" / 14"
  return (
    <div
      role="img"
      aria-label={alt}
      className={`absolute inset-0 grid place-items-center overflow-hidden ${className}`}
      style={{ background: `radial-gradient(120% 90% at 30% 20%, ${to} 0%, ${from} 70%)` }}
    >
      <div aria-hidden="true" className="absolute -right-6 -bottom-8 opacity-[0.08]">
        <Icon className="size-40" strokeWidth={1.25} />
      </div>
      <div aria-hidden="true" className="absolute inset-[30%] rounded-full bg-glow/25 blur-2xl" />
      <div aria-hidden="true" className="relative flex flex-col items-center gap-1 text-gold">
        <Icon className="size-12 drop-shadow-[0_6px_18px_rgba(255,106,43,0.55)] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110" strokeWidth={1.6} />
        {size && <span className="font-display text-2xl leading-none text-foreground/90">{size}&quot;</span>}
      </div>
    </div>
  )
}
