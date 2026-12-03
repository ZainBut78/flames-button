import type { Metadata } from 'next'
import { Suspense } from 'react'
import { TrackClient } from '@/components/checkout/track-client'
import { SiteShell } from '@/components/site-shell'

export const metadata: Metadata = { title: 'Track your order', robots: { index: false, follow: false } }

export default function TrackPage() {
  return (
    <SiteShell hideCartBar>
      <Suspense>
        <TrackClient />
      </Suspense>
    </SiteShell>
  )
}
