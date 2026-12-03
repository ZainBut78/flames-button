'use client'

import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Check, CheckCircle2, Info, Loader2, X, XCircle, type LucideIcon } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ApiError } from './api'

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ── Buttons ─────────────────────────────────────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-primary-foreground hover:brightness-110 shadow-sm shadow-primary/30',
  secondary: 'border border-border bg-secondary/60 text-foreground hover:bg-secondary',
  ghost: 'text-foreground/80 hover:bg-secondary hover:text-foreground',
  danger: 'border border-primary/40 bg-primary/10 text-red-300 hover:bg-primary/20',
  success: 'bg-emerald-600 text-white hover:bg-emerald-500',
}
const SIZE = { sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs', md: 'h-10 gap-2 rounded-xl px-4 text-sm', lg: 'h-12 gap-2 rounded-xl px-6 text-base' }

export function Button({ variant = 'secondary', size = 'md', loading, icon: Icon, className, children, disabled, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZE; loading?: boolean; icon?: LucideIcon }) {
  return (
    <button type="button" disabled={disabled || loading} className={cn('inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition-[background-color,filter,opacity,transform] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50', SIZE[size], VARIANT[variant], className)} {...p}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cn('grid size-9 shrink-0 place-items-center rounded-lg text-foreground/70 transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40', className)} {...p}>
      <Icon className="size-[18px]" aria-hidden="true" />
    </button>
  )
}

// ── Surfaces ────────────────────────────────────────────────────────────

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-2xl border border-border bg-card', className)} {...p}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, actions, className }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4', className)}>
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-4xl uppercase leading-none tracking-wide">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

type Tone = 'neutral' | 'red' | 'amber' | 'green' | 'blue' | 'violet' | 'gold'
const TONE: Record<Tone, string> = {
  neutral: 'bg-zinc-500/15 text-zinc-300',
  red: 'bg-primary/20 text-red-300',
  amber: 'bg-amber-500/15 text-amber-300',
  green: 'bg-emerald-500/15 text-emerald-300',
  blue: 'bg-sky-500/15 text-sky-300',
  violet: 'bg-violet-500/15 text-violet-300',
  gold: 'bg-gold/20 text-gold',
}
export function Badge({ tone = 'neutral', className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', TONE[tone], className)}>{children}</span>
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-secondary text-muted-foreground">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <p className="mt-1 text-lg font-semibold">{title}</p>
      {text && <p className="max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-muted-foreground', className)} aria-label="Loading" />
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-xl', className)} aria-hidden="true" />
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-5" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-11 w-full rounded-xl" style={{ opacity: 1 - i * 0.12 }} />
      ))}
    </div>
  )
}

export function ErrorNotice({ error, onRetry }: { error: ApiError | Error; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm">
      <XCircle className="mt-0.5 size-5 shrink-0 text-red-300" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-semibold">Couldn&apos;t load this</p>
        <p className="text-foreground/80">{error.message}</p>
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

// ── Form controls ───────────────────────────────────────────────────────

const CONTROL = 'w-full rounded-xl border border-border bg-secondary/50 px-3.5 text-sm outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/70 focus:border-primary focus:bg-background focus:shadow-[0_0_0_3px_rgba(227,38,47,0.2)] disabled:opacity-60'

export function Field({ label, hint, error, children, className }: { label?: string; hint?: string; error?: string | null; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      {label && <span className="mb-1.5 block text-sm font-medium">{label}</span>}
      {children}
      {error ? <span className="mt-1 block text-xs text-red-300">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

export function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL, 'h-10', className)} {...p} />
}
export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(CONTROL, 'min-h-24 resize-y py-2.5', className)} {...p} />
}
export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(CONTROL, 'h-10 appearance-none bg-[url("data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23c9b3a1%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>")] bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9', className)} {...p}>
      {children}
    </select>
  )
}

/** £ price box: shows pounds, hands back pence through onChange(string); convert with inputToPence. */
export function MoneyInput({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-muted-foreground">£</span>
      <Input inputMode="decimal" className={cn('pl-7', className)} {...p} />
    </div>
  )
}

export function Switch({ checked, onChange, label, disabled, size = 'md' }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; size?: 'sm' | 'md' }) {
  const w = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const k = size === 'sm' ? 'size-4' : 'size-5'
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={cn('relative shrink-0 rounded-full transition-colors disabled:opacity-50', w, checked ? 'bg-emerald-500' : 'bg-zinc-600')}>
      <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} className={cn('absolute top-0.5 block rounded-full bg-white shadow', k, checked ? 'right-0.5' : 'left-0.5')} />
    </button>
  )
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--primary)]" />
      {children}
    </label>
  )
}

/** Pill-style toggle button for choosing several things (allergens, branches…). */
export function Chip({ active, onClick, children, disabled }: { active: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={active} disabled={disabled} onClick={onClick} className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40', active ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-secondary/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground')}>
      {active && <Check className="size-3.5" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: string; count?: number }[] }) {
  const group = useId().replace(/:/g, '')
  return (
    <div role="tablist" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-secondary/40 p-1 [scrollbar-width:none]">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={cn('relative flex shrink-0 items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors', value === t.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
          {value === t.id && <motion.span layoutId={`tabs-${group}`} className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{t.label}</span>
          {t.count !== undefined && t.count > 0 && <span className="relative rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground tabular-nums">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

// ── Tables ──────────────────────────────────────────────────────────────

export const tableCls = {
  wrap: 'overflow-x-auto',
  table: 'w-full text-left text-sm',
  th: 'whitespace-nowrap border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground',
  td: 'border-b border-border/60 px-4 py-3 align-middle',
  tr: 'transition-colors hover:bg-secondary/40',
}

// ── Drawer & modal ──────────────────────────────────────────────────────

function useLockAndEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
}

/** Right-hand panel for editing/inspecting a record. */
export function Drawer({ open, onClose, title, subtitle, children, footer, width = 'max-w-xl' }: { open: boolean; onClose: () => void; title: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: string }) {
  useLockAndEsc(open, onClose)
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]">
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside role="dialog" aria-modal="true" className={cn('absolute inset-y-0 right-0 flex w-full flex-col border-l border-border bg-card shadow-2xl', width)} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 360, damping: 38 }}>
            <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold">{title}</h2>
                {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
              </div>
              <IconButton icon={X} label="Close" onClick={onClose} />
            </header>
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
            {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3.5">{footer}</footer>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

export function Modal({ open, onClose, title, children, footer, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: string }) {
  useLockAndEsc(open, onClose)
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-4">
          <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" className={cn('relative w-full rounded-2xl border border-border bg-card shadow-2xl', width)} initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}>
            <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
              <h2 className="text-lg font-semibold">{title}</h2>
              <IconButton icon={X} label="Close" onClick={onClose} />
            </header>
            <div className="px-5 py-5">{children}</div>
            {footer && <footer className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">{footer}</footer>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

// ── Toasts ──────────────────────────────────────────────────────────────

type ToastKind = 'success' | 'error' | 'info'
type ToastItem = { id: number; kind: ToastKind; message: string }
type ToastApi = { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void }
const ToastCtx = createContext<ToastApi | null>(null)
export const useToast = () => {
  const c = useContext(ToastCtx)
  if (!c) throw new Error('useToast outside AdminProviders')
  return c
}

const TOAST_ICON = { success: CheckCircle2, error: XCircle, info: Info }
const TOAST_COLOR = { success: 'text-emerald-400', error: 'text-red-400', info: 'text-sky-400' }

// ── Confirm dialog ──────────────────────────────────────────────────────

type ConfirmOpts = { title: string; message?: React.ReactNode; confirmLabel?: string; danger?: boolean; input?: { label: string; placeholder?: string; required?: boolean; multiline?: boolean } }
type ConfirmFn = (o: ConfirmOpts) => Promise<{ value: string } | null>
const ConfirmCtx = createContext<ConfirmFn | null>(null)
export const useConfirm = () => {
  const c = useContext(ConfirmCtx)
  if (!c) throw new Error('useConfirm outside AdminProviders')
  return c
}

/** Toasts + confirm dialogs for every admin page. */
export function AdminProviders({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const push = useCallback((kind: ToastKind, message: string) => {
    const id = ++seq.current
    setToasts((t) => [...t.slice(-3), { id, kind, message }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500)
  }, [])
  const toast = useMemo<ToastApi>(() => ({ success: (m) => push('success', m), error: (m) => push('error', m), info: (m) => push('info', m) }), [push])

  const [dlg, setDlg] = useState<{ opts: ConfirmOpts; resolve: (v: { value: string } | null) => void } | null>(null)
  const [text, setText] = useState('')
  const confirm = useCallback<ConfirmFn>((opts) => new Promise((resolve) => { setText(''); setDlg({ opts, resolve }) }), [])
  const close = (v: { value: string } | null) => {
    dlg?.resolve(v)
    setDlg(null)
  }
  const needs = dlg?.opts.input?.required && !text.trim()

  return (
    <ToastCtx.Provider value={toast}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <Modal
          open={!!dlg}
          onClose={() => close(null)}
          title={dlg?.opts.title ?? ''}
          footer={
            <>
              <Button onClick={() => close(null)}>Cancel</Button>
              <Button variant={dlg?.opts.danger ? 'danger' : 'primary'} disabled={!!needs} onClick={() => close({ value: text.trim() })}>
                {dlg?.opts.confirmLabel ?? 'Confirm'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {dlg?.opts.danger && (
              <div className="flex items-center gap-2 text-sm text-red-300">
                <AlertTriangle className="size-4" aria-hidden="true" /> This can&apos;t be undone.
              </div>
            )}
            {dlg?.opts.message && <div className="text-sm text-foreground/85">{dlg.opts.message}</div>}
            {dlg?.opts.input && (
              <Field label={dlg.opts.input.label}>
                {dlg.opts.input.multiline ? <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={dlg.opts.input.placeholder} /> : <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={dlg.opts.input.placeholder} onKeyDown={(e) => e.key === 'Enter' && !needs && close({ value: text.trim() })} />}
              </Field>
            )}
          </div>
        </Modal>
        <div className="pointer-events-none fixed right-4 bottom-4 z-[80] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
          <AnimatePresence>
            {toasts.map((t) => {
              const Icon = TOAST_ICON[t.kind]
              return (
                <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} className="pointer-events-auto flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-xl">
                  <Icon className={cn('mt-0.5 size-5 shrink-0', TOAST_COLOR[t.kind])} aria-hidden="true" />
                  <p className="flex-1">{t.message}</p>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  )
}

/**
 * Run an async admin action with a toast on success/failure:
 *   const run = useRun();  await run(() => api(...), 'Saved')
 * Returns the result, or undefined if it failed (the error was already shown).
 */
export function useRun() {
  const toast = useToast()
  return useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
      try {
        const r = await fn()
        if (success) toast.success(success)
        return r
      } catch (e) {
        toast.error(e instanceof ApiError ? (e.firstField ?? e.message) : (e as Error).message || 'Something went wrong')
        return undefined
      }
    },
    [toast],
  )
}
