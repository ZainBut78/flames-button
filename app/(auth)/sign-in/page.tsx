import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SignInForm } from '@/components/auth/auth-forms'
import { FormFallback } from '@/components/auth/form-fallback'

export const metadata: Metadata = { title: 'Sign in | Flames Burton' }

export default function SignInPage() {
  // Google sign-in is offered only when the shop has set it up (keys in .env at build time).
  const googleEnabled = !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET
  return (
    <Suspense fallback={<FormFallback />}>
      <SignInForm googleEnabled={googleEnabled} />
    </Suspense>
  )
}
