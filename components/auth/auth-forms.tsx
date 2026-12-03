'use client'

import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle, Check, Eye, EyeOff, Loader2, Lock, Mail, User } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { authClient } from '@/lib/auth-client'

/** Only ever go to a path on this site (stops "?next=https://evil.example" open redirects). */
const safeNext = (v: string | null) => (v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '/')
const withNext = (path: string, next: string) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`)

type AuthError = { message?: string; status?: number; code?: string } | null

function friendly(err: AuthError): string | null {
  if (!err) return null
  if (err.status === 429) return 'Too many attempts. Please wait a minute and try again.'
  if (err.code === 'INVALID_EMAIL_OR_PASSWORD') return "That email and password don't match. Try again, or reset your password."
  if (err.code?.startsWith('USER_ALREADY_EXISTS')) return 'An account with this email already exists. Try signing in instead.'
  if (err.code === 'PASSWORD_TOO_SHORT') return 'Your password needs at least 10 characters.'
  if (err.code === 'INVALID_TOKEN') return 'This link has expired or was already used. Ask for a new one.'
  return err.message || 'Something went wrong. Please try again.'
}

// ── Pieces ──────────────────────────────────────────────────────────────

function Heading({ title, subtitle }: { title: string; subtitle: React.ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="font-display text-5xl uppercase leading-none">{title}</h1>
      <p className="mt-3 text-muted-foreground">{subtitle}</p>
    </div>
  )
}

function Field({
  label,
  icon: Icon,
  right,
  ...input
}: { label: string; icon: typeof Mail; right?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        {right}
      </div>
      <div className="relative">
        <Icon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          id={id}
          {...input}
          className="h-12 w-full rounded-xl border border-border bg-secondary/60 pr-4 pl-11 text-base outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/70 focus:border-primary focus:bg-background focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)]"
        />
      </div>
    </div>
  )
}

function PasswordField({ label, meter, right, ...input }: { label: string; meter?: boolean; right?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false)
  const id = useId()
  const value = String(input.value ?? '')
  const score = [value.length >= 10, /[a-z]/.test(value) && /[A-Z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value) || value.length >= 16].filter(Boolean).length
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        {right}
      </div>
      <div className="relative">
        <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          id={id}
          {...input}
          type={show ? 'text' : 'password'}
          className="h-12 w-full rounded-xl border border-border bg-secondary/60 pr-12 pl-11 text-base outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/70 focus:border-primary focus:bg-background focus:shadow-[0_0_0_3px_rgba(227,38,47,0.25)]"
        />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground">
          {show ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
          <span className="sr-only">{show ? 'Hide password' : 'Show password'}</span>
        </button>
      </div>
      {meter && (
        <div className="mt-2">
          <div className="flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={`h-1 flex-1 rounded-full transition-colors ${value && n <= score ? (score <= 1 ? 'bg-primary' : score <= 2 ? 'bg-accent' : 'bg-gold') : 'bg-secondary'}`} />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">At least 10 characters. A short phrase you&apos;ll remember works well.</p>
        </div>
      )}
    </div>
  )
}

function ErrorBox({ message }: { message: string | null }) {
  return (
    <AnimatePresence>
      {message && (
        <motion.p
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="flex items-start gap-2 overflow-hidden rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {message}
        </motion.p>
      )}
    </AnimatePresence>
  )
}

function Submit({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <motion.button
      type="submit"
      disabled={busy}
      whileTap={{ scale: 0.98 }}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30 transition-opacity disabled:opacity-60"
    >
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </motion.button>
  )
}

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.81Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.29 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4.01-3.1Z" />
    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.87 8.88 4.76 12 4.76Z" />
  </svg>
)

function SocialSection({ googleEnabled, next }: { googleEnabled: boolean; next: string }) {
  if (!googleEnabled) return null
  return (
    <>
      <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-widest text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <button
        type="button"
        onClick={() => authClient.signIn.social({ provider: 'google', callbackURL: next })}
        className="flex h-12 w-full items-center justify-center gap-3 rounded-full border border-border bg-secondary/60 font-semibold transition-colors hover:border-foreground/40 hover:bg-secondary"
      >
        <GoogleLogo />
        Continue with Google
      </button>
    </>
  )
}

/** Already signed in? Don't show a login form — go where they were heading. */
function useRedirectIfSignedIn(next: string, blocked: React.RefObject<boolean>) {
  const router = useRouter()
  const { data } = authClient.useSession()
  useEffect(() => {
    if (data && !blocked.current) router.replace(next)
  }, [data, next, router, blocked])
}

// ── Forms ───────────────────────────────────────────────────────────────

export function SignInForm({ googleEnabled }: { googleEnabled: boolean }) {
  const params = useSearchParams()
  const next = safeNext(params.get('next'))
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(params.get('error') ? 'Sign-in with Google did not work. Please try again.' : null)
  const [busy, setBusy] = useState(false)
  const noRedirect = useRef(false)
  useRedirectIfSignedIn(next, noRedirect)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await authClient.signIn.email({ email: email.trim(), password })
    if (error) {
      setError(friendly(error))
      setBusy(false)
      return
    }
    router.replace(next)
  }

  return (
    <div>
      <Heading title="Welcome back" subtitle="Sign in to reorder your favourites and track your food." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorBox message={error} />
        <Field label="Email" icon={Mail} type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Your password"
          right={
            <Link href={withNext('/forgot-password', next)} className="text-xs font-semibold text-primary hover:underline">
              Forgot password?
            </Link>
          }
        />
        <Submit busy={busy}>Sign in</Submit>
      </form>
      <SocialSection googleEnabled={googleEnabled} next={next} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New here?{' '}
        <Link href={withNext('/sign-up', next)} className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  )
}

export function SignUpForm({ googleEnabled }: { googleEnabled: boolean }) {
  const params = useSearchParams()
  const next = safeNext(params.get('next'))
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [marketing, setMarketing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [doneEmail, setDoneEmail] = useState<string | null>(null)
  const noRedirect = useRef(false)
  useRedirectIfSignedIn(next, noRedirect)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 10) return setError('Your password needs at least 10 characters.')
    setBusy(true)
    noRedirect.current = true // we show our own "welcome" screen first
    const { error } = await authClient.signUp.email({ name: name.trim(), email: email.trim(), password, marketingOptIn: marketing })
    if (error) {
      noRedirect.current = false
      setError(friendly(error))
      setBusy(false)
      return
    }
    setDoneEmail(email.trim())
    setBusy(false)
  }

  if (doneEmail) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 14 }} className="mx-auto grid size-20 place-items-center rounded-full bg-gold text-background">
          <Check className="size-11" aria-hidden="true" />
        </motion.span>
        <h1 className="mt-6 font-display text-5xl uppercase leading-none">You&apos;re in!</h1>
        <p className="mx-auto mt-3 max-w-sm text-muted-foreground">
          Welcome to Flames Burton. We&apos;ve sent a confirmation link to <strong className="text-foreground">{doneEmail}</strong> — tap it when you get a moment.
        </p>
        <button type="button" onClick={() => router.replace(next)} className="mt-8 h-12 w-full rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground shadow-lg shadow-primary/30">
          Start ordering
        </button>
      </motion.div>
    )
  }

  return (
    <div>
      <Heading title="Join the crew" subtitle="Create an account to reorder in two taps and keep your addresses." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorBox message={error} />
        <Field label="Your name" icon={User} autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Sam Jones" maxLength={120} />
        <Field label="Email" icon={Mail} type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <PasswordField label="Password" meter autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Choose a password" />
        <label className="flex cursor-pointer items-start gap-3 text-sm text-muted-foreground">
          <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
          Send me occasional offers by email (optional — we&apos;ll always email you about your orders).
        </label>
        <Submit busy={busy}>Create account</Submit>
      </form>
      <SocialSection googleEnabled={googleEnabled} next={next} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href={withNext('/sign-in', next)} className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  )
}

export function ForgotPasswordForm() {
  const params = useSearchParams()
  const next = safeNext(params.get('next'))
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${window.location.origin}/reset-password` })
    setBusy(false)
    // The same reply whether or not the email has an account, so this can't be used to find accounts.
    if (error?.status === 429) return setError(friendly(error))
    setSent(true)
  }

  if (sent) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <span className="grid size-16 place-items-center rounded-full bg-gold text-background">
          <Mail className="size-8" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-5xl uppercase leading-none">Check your email</h1>
        <p className="mt-3 text-muted-foreground">
          If there&apos;s an account for <strong className="text-foreground">{email.trim()}</strong>, we&apos;ve sent a link to choose a new password. It works for 1 hour.
        </p>
        <Link href={withNext('/sign-in', next)} className="mt-8 flex h-12 w-full items-center justify-center rounded-full border border-border font-semibold hover:border-primary">
          Back to sign in
        </Link>
      </motion.div>
    )
  }

  return (
    <div>
      <Heading title="Forgot it?" subtitle="No problem. Enter your email and we'll send you a link to reset your password." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorBox message={error} />
        <Field label="Email" icon={Mail} type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <Submit busy={busy}>Send reset link</Submit>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link href={withNext('/sign-in', next)} className="font-semibold text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  )
}

export function ResetPasswordForm() {
  const params = useSearchParams()
  const token = params.get('token')
  const invalid = !token || params.get('error') === 'INVALID_TOKEN'
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  if (invalid) {
    return (
      <div>
        <span className="grid size-16 place-items-center rounded-full bg-primary/15 text-primary">
          <AlertCircle className="size-8" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-5xl uppercase leading-none">Link expired</h1>
        <p className="mt-3 text-muted-foreground">This password link is no longer valid. Links work once, for one hour.</p>
        <Link href="/forgot-password" className="mt-8 flex h-12 w-full items-center justify-center rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground">
          Send a new link
        </Link>
      </div>
    )
  }

  if (done) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <span className="grid size-16 place-items-center rounded-full bg-gold text-background">
          <Check className="size-8" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-5xl uppercase leading-none">Password updated</h1>
        <p className="mt-3 text-muted-foreground">You can now sign in with your new password. We&apos;ve signed you out everywhere else for safety.</p>
        <Link href="/sign-in" className="mt-8 flex h-12 w-full items-center justify-center rounded-full bg-primary font-semibold uppercase tracking-wide text-primary-foreground">
          Sign in
        </Link>
      </motion.div>
    )
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 10) return setError('Your password needs at least 10 characters.')
    if (password !== confirm) return setError("The two passwords don't match.")
    setBusy(true)
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! })
    setBusy(false)
    if (error) return setError(friendly(error))
    setDone(true)
  }

  return (
    <div>
      <Heading title="New password" subtitle="Choose a password you haven't used here before." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorBox message={error} />
        <PasswordField label="New password" meter autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 10 characters" />
        <PasswordField label="Confirm password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" />
        <Submit busy={busy}>Save password</Submit>
      </form>
    </div>
  )
}
