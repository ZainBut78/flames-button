import { cacheLife } from 'next/cache'

/** Cached server component: the year is part of the static shell and refreshes daily. */
export async function CurrentYear() {
  'use cache'
  cacheLife('days')
  return <>{new Date().getFullYear()}</>
}
