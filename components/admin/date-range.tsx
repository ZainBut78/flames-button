'use client'

import { useEffect, useState } from 'react'
import { londonDate } from '@/lib/format'
import { Input, cn } from './ui'

export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type Range = { from: string; to: string }
type Preset = { id: string; label: string; make: (today: string) => Range }
const PRESETS: Preset[] = [
  { id: 'today', label: 'Today', make: (t) => ({ from: t, to: t }) },
  { id: 'yesterday', label: 'Yesterday', make: (t) => ({ from: addDays(t, -1), to: addDays(t, -1) }) },
  { id: '7d', label: '7 days', make: (t) => ({ from: addDays(t, -6), to: t }) },
  { id: '30d', label: '30 days', make: (t) => ({ from: addDays(t, -29), to: t }) },
  { id: 'month', label: 'This month', make: (t) => ({ from: `${t.slice(0, 8)}01`, to: t }) },
]

/** Returns null until mounted (so nothing date-dependent renders during prerender). */
export function useRange(initial = 'today') {
  const [range, setRange] = useState<Range | null>(null)
  const [preset, setPreset] = useState<string>(initial)
  useEffect(() => {
    setRange(PRESETS.find((p) => p.id === initial)!.make(londonDate()))
  }, [initial])
  const pick = (id: string) => {
    setPreset(id)
    setRange(PRESETS.find((p) => p.id === id)!.make(londonDate()))
  }
  const custom = (r: Range) => {
    setPreset('custom')
    setRange(r)
  }
  return { range, preset, pick, custom }
}

export function RangePicker({ range, preset, onPick, onCustom }: { range: Range | null; preset: string; onPick: (id: string) => void; onCustom: (r: Range) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex gap-1 rounded-xl border border-border bg-secondary/40 p-1">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" onClick={() => onPick(p.id)} aria-pressed={preset === p.id} className={cn('rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors', preset === p.id ? 'bg-card text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground')}>
            {p.label}
          </button>
        ))}
      </div>
      {range && (
        <div className="flex items-center gap-1.5">
          <Input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && onCustom({ ...range, from: e.target.value })} className="h-9 w-40" aria-label="From" />
          <span className="text-muted-foreground">→</span>
          <Input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && onCustom({ ...range, to: e.target.value })} className="h-9 w-40" aria-label="To" />
        </div>
      )}
    </div>
  )
}
