/** Client-safe formatting of opening hours, e.g. "Mon–Thu, Sun · 4:15pm – 3am". */
export type Slot = { dayOfWeek: number; opensAt: string; closesAt: string }

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** "16:15:00" → "4:15pm", "03:00" → "3am", "00:00" → "midnight", "12:00" → "noon". */
export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  if (h === 0 && m === 0) return 'midnight'
  if (h === 12 && m === 0) return 'noon'
  const suffix = h < 12 ? 'am' : 'pm'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''}${suffix}`
}

/** [0,1,2,3,6] → "Mon–Thu, Sun" */
function dayList(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b)
  const runs: [number, number][] = []
  for (const d of sorted) {
    const last = runs[runs.length - 1]
    if (last && d === last[1] + 1) last[1] = d
    else runs.push([d, d])
  }
  return runs.map(([a, b]) => (a === b ? DAYS[a] : b === a + 1 ? `${DAYS[a]}, ${DAYS[b]}` : `${DAYS[a]}–${DAYS[b]}`)).join(', ')
}

/** Groups days that share identical hours. Returns lines like { days: "Fri, Sat", hours: "4:15pm – 4am" }. */
export function summariseHours(slots: readonly Slot[]): { days: string; hours: string }[] {
  if (slots.length === 0) return []
  const byDay = new Map<number, string>()
  for (let d = 0; d < 7; d++) {
    const today = slots.filter((s) => s.dayOfWeek === d).sort((a, b) => a.opensAt.localeCompare(b.opensAt))
    byDay.set(d, today.length ? today.map((s) => `${formatTime(s.opensAt)} – ${formatTime(s.closesAt)}`).join(', ') : 'Closed')
  }
  const groups = new Map<string, number[]>()
  for (const [d, h] of byDay) groups.set(h, [...(groups.get(h) ?? []), d])
  if (groups.size === 1) return [{ days: 'Every day', hours: [...groups.keys()][0] }]
  return [...groups].map(([hours, days]) => ({ days: dayList(days), hours })).sort((a, b) => DAYS.indexOf(a.days.slice(0, 3)) - DAYS.indexOf(b.days.slice(0, 3)))
}

/** The latest closing time across the week, e.g. "4am" — for "open till …" headlines. */
export function latestClose(slots: readonly Slot[]): string | null {
  if (slots.length === 0) return null
  // Times past midnight count as later than evening times.
  const score = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return (h < 12 ? h + 24 : h) * 60 + m
  }
  return formatTime(slots.reduce((best, s) => (score(s.closesAt) > score(best) ? s.closesAt : best), slots[0].closesAt))
}

/** The most common closing time, e.g. "3am" (what's true most nights). */
export function usualClose(slots: readonly Slot[]): string | null {
  if (slots.length === 0) return null
  const counts = new Map<string, number>()
  for (const s of slots) counts.set(s.closesAt, (counts.get(s.closesAt) ?? 0) + 1)
  return formatTime([...counts].sort((a, b) => b[1] - a[1])[0][0])
}

/** UK number → the digits wa.me wants (country code, no "+" or leading 0): "01283 543000" → "441283543000". */
export function toWaNumber(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (raw.trim().startsWith('+') || raw.trim().startsWith('00')) return d.replace(/^00/, '')
  if (d.startsWith('44')) return d
  if (d.startsWith('0')) return `44${d.slice(1)}`
  return d
}

/** "01283543000" → "01283 543000" (UK 5+6 split; other shapes are left alone). */
export function formatUkPhone(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (/^0\d{10}$/.test(d)) return d.startsWith('07') || d.startsWith('02') ? `${d.slice(0, d.startsWith('02') ? 3 : 5)} ${d.slice(d.startsWith('02') ? 3 : 5)}` : `${d.slice(0, 5)} ${d.slice(5)}`
  return raw
}
