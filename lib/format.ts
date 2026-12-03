/** Date/time formatting in the shop's time zone (Europe/London). Safe on client and server. */
const TZ = 'Europe/London'

const time = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const day = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
const dayLong = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

const asDate = (v: Date | string | number) => (v instanceof Date ? v : new Date(v))

/** "19:45" */
export const formatTime = (v: Date | string | number) => time.format(asDate(v))
/** "Sat 22 Nov" */
export const formatDay = (v: Date | string | number) => day.format(asDate(v))
/** "22 Nov 2026" */
export const formatDate = (v: Date | string | number) => dayLong.format(asDate(v))
/** "Sat 22 Nov, 19:45" — or just "19:45" when it's today. */
export function formatWhen(v: Date | string | number, now = new Date()) {
  const d = asDate(v)
  return ymd.format(d) === ymd.format(now) ? `Today ${formatTime(d)}` : `${formatDay(d)} ${formatTime(d)}`
}
/** "YYYY-MM-DD" in London for a date. */
export const londonDate = (v: Date | string | number = new Date()) => ymd.format(asDate(v))

/** "just now", "4 min", "2 h 10 min" — for how long an order has been waiting. */
export function elapsed(since: Date | string | number, now = Date.now()) {
  const mins = Math.max(0, Math.floor((now - asDate(since).getTime()) / 60_000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  return `${h} h ${mins % 60} min`
}
export const minutesSince = (since: Date | string | number, now = Date.now()) => Math.max(0, Math.floor((now - asDate(since).getTime()) / 60_000))
