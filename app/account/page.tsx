import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AccountClient } from '@/components/account/account-client'
import { SiteShell } from '@/components/site-shell'

export const metadata: Metadata = { title: 'My account', robots: { index: false, follow: false } }

export default function AccountPage() {
  return (
    <SiteShell hideCartBar>
      <Suspense>
        <AccountClient />
      </Suspense>
    </SiteShell>
  )
}
