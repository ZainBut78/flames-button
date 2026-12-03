import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ForgotPasswordForm } from '@/components/auth/auth-forms'
import { FormFallback } from '@/components/auth/form-fallback'

export const metadata: Metadata = { title: 'Reset password | Flames Burton' }

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<FormFallback />}>
      <ForgotPasswordForm />
    </Suspense>
  )
}
