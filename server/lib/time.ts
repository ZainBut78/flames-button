/**
 * Time helpers. Everything is *stored* in UTC; opening hours are *evaluated*
 * in the branch's local time (Europe/London), which handles GMT/BST for us.
 */
export const BUSINESS_TZ = 'Europe/London'

export type OpeningSlot = {
  /** 0 = Monday … 6 = Sunday */
  dayOfWeek: number
  /** "HH:MM" or "HH:MM:SS" local time */
  opensAt: string
  /** "HH:MM" or "HH:MM:SS". Earlier than opensAt = runs past midnight. Equal = open 24h. */
  closesAt: string
}

export type LocalParts = {
  /** "YYYY-MM-DD" in the business time zone */
  date: string
  /** 0 = Monday … 6 = Sunday */
  dayOfWeek: number
  /** minutes since local midnight */
  minutes: number
}

const WEEKDAY: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(tz: string) {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    formatters.set(tz, f)
  }
  return f
}

export function localParts(at: Date, tz = BUSINESS_TZ): LocalParts {
  const parts = Object.fromEntries(formatter(tz).formatToParts(at).map((p) => [p.type, p.value]))
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    dayOfWeek: WEEKDAY[parts.weekday],
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

export function timeToMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t)
  if (!m) throw new RangeError(`invalid time "${t}"`)
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) throw new RangeError(`invalid time "${t}"`)
  return h * 60 + min
}

function previousDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const prev = new Date(Date.UTC(y, m - 1, d - 1))
  return prev.toISOString().slice(0, 10)
}

/**
 * Is the branch open at `at`?
 * @param closures local dates ("YYYY-MM-DD") on which the branch is closed all day.
 *   A closure also cancels the after-midnight part of that day's late slot.
 */
export function isOpenAt(
  hours: readonly OpeningSlot[],
  closures: ReadonlySet<string> | readonly string[],
  at: Date,
  tz = BUSINESS_TZ,
): boolean {
  const closed = closures instanceof Set ? closures : new Set(closures as readonly string[])
  const local = localParts(at, tz)
  const m = local.minutes

  if (!closed.has(local.date)) {
    for (const slot of hours) {
      if (slot.dayOfWeek !== local.dayOfWeek) continue
      const o = timeToMinutes(slot.opensAt)
      const c = timeToMinutes(slot.closesAt)
      if (o === c) return true // open 24h
      if (c > o ? m >= o && m < c : m >= o) return true
    }
  }

  // Yesterday's slot that runs past midnight into today.
  const prevDate = previousDate(local.date)
  const prevDay = (local.dayOfWeek + 6) % 7
  if (!closed.has(prevDate)) {
    for (const slot of hours) {
      if (slot.dayOfWeek !== prevDay) continue
      const o = timeToMinutes(slot.opensAt)
      const c = timeToMinutes(slot.closesAt)
      if (c < o && m < c) return true
    }
  }
  return false
}

/**
 * The UTC instant of local midnight on `date` ("YYYY-MM-DD") in the business
 * time zone. E.g. 2026-07-15 → 2026-07-14T23:00:00Z (BST), 2026-01-14 → 2026-01-14T00:00:00Z (GMT).
 */
export function localMidnightUtc(date: string, tz = BUSINESS_TZ): Date {
  const [y, m, d] = date.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  const wall = localParts(new Date(guess), tz)
  const [wy, wm, wd] = wall.date.split('-').map(Number)
  const offsetMs = Date.UTC(wy, wm - 1, wd) + wall.minutes * 60_000 - guess
  return new Date(guess - offsetMs)
}

/** Next calendar date, "YYYY-MM-DD". */
export function nextDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * Local-date range (inclusive) → [startUtc, endUtcExclusive).
 * Defaults to "today" in the business time zone.
 */
export function localDateRange(from?: string, to?: string, now = new Date()) {
  const today = localParts(now).date
  const f = from ?? today
  const t = to ?? f
  return { from: f, to: t, start: localMidnightUtc(f), end: localMidnightUtc(nextDate(t)) }
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000)
}
