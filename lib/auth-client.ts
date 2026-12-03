'use client'

import { inferAdditionalFields } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'

/** Browser-side auth: sign-in, sign-up, sign-out, password reset and the reactive `useSession()` hook. */
export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: {
        marketingOptIn: { type: 'boolean', required: false },
        phone: { type: 'string', required: false },
      },
    }),
  ],
})
