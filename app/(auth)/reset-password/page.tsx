import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ResetPasswordForm } from '@/components/auth/auth-forms'
import { FormFallback } from '@/components/auth/form-fallback'

export const metadata: Metadata = { title: 'New password | Flames Burton' }

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<FormFallback />}>
      <ResetPasswordForm />
    </Suspense>
  )
}
