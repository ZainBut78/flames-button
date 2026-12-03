import 'server-only'
import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * Marks a password-reset request as a staff invite, so Better Auth's
 * sendResetPassword callback sends the "welcome" email instead of "reset".
 * Scoped to the async call chain of one request — no globals leak between users.
 */
export const inviteContext = new AsyncLocalStorage<{ invite: true }>()
