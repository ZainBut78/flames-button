import { toNextJsHandler } from 'better-auth/next-js'
import { auth } from '@/server/auth/auth'

// Better Auth: sign-up, sign-in, Google OAuth callback, verify email, reset password, sign-out…
export const { GET, POST, PATCH, PUT, DELETE } = toNextJsHandler((request) => auth().handler(request))
