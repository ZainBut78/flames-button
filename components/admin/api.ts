'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiError extends Error {
  code: string
  status: number
  fields?: Record<string, string[]>
  details?: unknown
  constructor(status: number, body: { error?: { code?: string; message?: string; fields?: Record<string, string[]>; details?: unknown } } | null) {
    super(body?.error?.message ?? 'Something went wrong. Please try again.')
    this.status = status
    this.code = body?.error?.code ?? 'INTERNAL'
    this.fields = body?.error?.fields
    this.details = body?.error?.details
  }
  /** The first field-level message, if the server sent any. */
  get firstField() {
    const f = this.fields && Object.values(this.fields)[0]
    return f?.[0]
  }
}

/** JSON request to our own API. Throws ApiError on any non-2xx. */
export async function api<T = any>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = opts.body !== undefined
  const r = await fetch(url, {
    method: opts.method ?? 'GET',
    headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  })
  const text = await r.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {}
  if (!r.ok) throw new ApiError(r.status, json)
  return json as T
}

/** Build a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>) {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v))
  const s = u.toString()
  return s ? `?${s}` : ''
}

/**
 * GET a URL and keep it fresh. `url = null` pauses it. `refreshMs` polls while the tab is visible.
 * `reload()` refetches without clearing what's on screen; `setData` lets a page patch the data optimistically.
 */
export function useApi<T = any>(url: string | null, opts: { refreshMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(url !== null)
  const seq = useRef(0)

  const load = useCallback(
    async (quiet = false) => {
      if (url === null) return
      const id = ++seq.current
      if (!quiet) setLoading(true)
      try {
        const d = await api<T>(url)
        if (id === seq.current) {
          setData(d)
          setError(null)
        }
      } catch (e) {
        if (id === seq.current) setError(e as ApiError)
      } finally {
        if (id === seq.current) setLoading(false)
      }
    },
    [url],
  )

  useEffect(() => {
    setData(null)
    setError(null)
    if (url === null) {
      setLoading(false)
      return
    }
    load()
  }, [url, load])

  useEffect(() => {
    if (!opts.refreshMs || url === null) return
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(true)
    }, opts.refreshMs)
    return () => window.clearInterval(t)
  }, [opts.refreshMs, url, load])

  const reload = useCallback(() => load(true), [load])
  return { data, error, loading, reload, setData }
}

/**
 * A cursor-paginated list. `url` already holds the filters (and `limit`); `listKey` is the array's key in the
 * response. Changing `url` starts over; `loadMore()` appends the next page; `reload()` refetches page one.
 */
export function usePaged<T, M = Record<string, unknown>>(url: string | null, listKey: string) {
  const [items, setItems] = useState<T[] | null>(null)
  const [next, setNext] = useState<string | number | null>(null)
  const [meta, setMeta] = useState<M | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [more, setMore] = useState(false)
  const seq = useRef(0)

  const load = useCallback(
    async (reset: boolean) => {
      if (url === null) return
      const id = ++seq.current
      try {
        const d = await api<Record<string, unknown>>(reset ? url : `${url}${url.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(String(next))}`)
        if (id !== seq.current) return
        const list = (d[listKey] as T[]) ?? []
        setItems((cur) => (reset ? list : [...(cur ?? []), ...list]))
        setNext((d.nextCursor as string | number | null) ?? null)
        setMeta(d as unknown as M)
        setError(null)
      } catch (e) {
        if (id === seq.current) setError(e as ApiError)
      }
    },
    [url, listKey, next],
  )

  useEffect(() => {
    setItems(null)
    setNext(null)
    if (url !== null) load(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  return {
    items,
    setItems,
    meta,
    error,
    hasMore: next !== null,
    more,
    loadMore: async () => {
      setMore(true)
      await load(false)
      setMore(false)
    },
    reload: () => load(true),
  }
}

/** Pence ⇄ pounds for price inputs. */
export const penceToInput = (p: number | null | undefined) => (p === null || p === undefined ? '' : (p / 100).toFixed(2))
export function inputToPence(v: string): number | null {
  const n = Number(v.replace(/[£,\s]/g, ''))
  if (!v.trim() || !Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}
