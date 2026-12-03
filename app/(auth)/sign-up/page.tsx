import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SignUpForm } from '@/components/auth/auth-forms'
import { FormFallback } from '@/components/auth/form-fallback'

export const metadata: Metadata = { title: 'Create account | Flames Burton' }

export default function SignUpPage() {
  const googleEnabled = !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET
  return (
    <Suspense fallback={<FormFallback />}>
      <SignUpForm googleEnabled={googleEnabled} />
    </Suspense>
  )
}
