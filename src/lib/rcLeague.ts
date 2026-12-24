// Client side of the public league-stats lookup (/api/rollercoin/league).
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CurrencyKey } from '../types'

export interface RcLeagueCurrency {
  networkPowerGh: number  // league network power, Gh/s (live snapshot, or the daily average)
  perBlock: number        // reward per block, whole coins
  blockTimeSec?: number   // seconds per block (live: the last block's length)
  date: string            // UTC day the numbers are from
  code: string            // RollerCoin's currency code (SAT, ETH_SMALL…)
}

export interface RcLeagueStats {
  league: string
  leagueId: string
  date: string
  basis: 'daily-average' | 'live'
  capturedAt?: string     // live: when the stats were read from RollerCoin
  fetchedAt: string
  cached?: boolean
  currencies: Partial<Record<CurrencyKey, RcLeagueCurrency>>
}

const LS_PREFIX = 'rollertoolkit_rc_league:'
const FRESH_MS = 10 * 60 * 1000

function readCache(league: string): RcLeagueStats | null {
  try {
    const v = JSON.parse(localStorage.getItem(LS_PREFIX + league) || 'null')
    return v?.currencies ? { ...v, cached: true } : null
  } catch { return null }
}

export async function fetchRcLeague(league: string, signal?: AbortSignal): Promise<RcLeagueStats> {
  const res = await fetch(`/api/rollercoin/league?league=${encodeURIComponent(league)}`, { signal })
  const text = await res.text()
  let body: any = null
  try { body = JSON.parse(text) } catch { /* not JSON */ }
  if (!body) {
    throw new Error(text.trimStart().startsWith('<')
      ? 'League stats need the server functions: run the site with "npm run dev" (or "vercel dev"), or use the deployed site.'
      : `League lookup failed (${res.status}).`)
  }
  if (!res.ok) throw new Error(body.error || `League lookup failed (${res.status}).`)
  try { localStorage.setItem(LS_PREFIX + league, JSON.stringify(body)) } catch { /* storage full */ }
  return body as RcLeagueStats
}

// Live stats older than this: ask the server to collect new ones (in the background; the server itself collects
// at most every 30 minutes, so one browser asking at most every 10 minutes is plenty)
const LIVE_STALE_MS = 30 * 60 * 1000
const ASK_EVERY_MS = 10 * 60 * 1000
const LS_ASKED = 'rollertoolkit_rc_collect_asked'
let collecting: Promise<boolean> | null = null
/** true when the server collected new live stats */
function askCollect(): Promise<boolean> {
  if (collecting) return collecting
  try {
    if (Date.now() - Number(localStorage.getItem(LS_ASKED) || 0) < ASK_EVERY_MS) return Promise.resolve(false)
    localStorage.setItem(LS_ASKED, String(Date.now()))
  } catch { /* no storage: ask anyway */ }
  collecting = fetch('/api/rollercoin/league?collect=1')
    .then(r => r.json()).then(j => !!j?.ok).catch(() => false)
    .finally(() => { collecting = null })
  return collecting
}
const isStale = (d: RcLeagueStats | null) =>
  !!d && (d.basis !== 'live' || !d.capturedAt || Date.now() - new Date(d.capturedAt).getTime() > LIVE_STALE_MS)

/**
 * League stats from RollerCoin for the chosen league: fetched automatically,
 * kept for 10 minutes per league, last good copy shown while refreshing or offline.
 */
export function useRcLeague(league: string) {
  const [data, setData] = useState<RcLeagueStats | null>(() => readCache(league))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ctrl = useRef<AbortController | null>(null)

  const load = useCallback(async (force = false) => {
    if (!league) {
      ctrl.current?.abort()
      setData(null)
      setLoading(false)
      setError(null)
      return
    }
    const cached = readCache(league)
    setData(cached)
    setError(null)
    if (!force && cached && Date.now() - new Date(cached.fetchedAt).getTime() < FRESH_MS) return
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setLoading(true)
    try {
      const fresh = await fetchRcLeague(league, c.signal)
      if (!c.signal.aborted) setData(fresh)
      // old (or only the daily average): have the server collect live stats, then show them
      if (isStale(fresh)) askCollect().then(ok => {
        if (!ok || c.signal.aborted) return
        fetchRcLeague(league, c.signal).then(d => { if (!c.signal.aborted) setData(d) }).catch(() => {})
      })
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'League lookup failed.')
    } finally {
      if (!c.signal.aborted) setLoading(false)
    }
  }, [league])

  useEffect(() => {
    load()
    return () => ctrl.current?.abort()
  }, [load])

  return { data, loading, error, refresh: () => load(true) }
}
