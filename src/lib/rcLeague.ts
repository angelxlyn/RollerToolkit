// Client side of the public league-stats lookup (/api/rc/league).
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CurrencyKey } from '../types'

export interface RcLeagueCurrency {
  networkPowerGh: number  // league network power, Gh/s (daily average)
  perBlock: number        // reward per block, whole coins
  blockTimeSec: number    // seconds per block
  date: string            // UTC day the numbers are from
  code: string            // RollerCoin's currency code (SAT, ETH_SMALL…)
}

export interface RcLeagueStats {
  league: string
  leagueId: string
  date: string
  basis: 'daily-average'
  fetchedAt: string
  cached?: boolean
  currencies: Partial<Record<CurrencyKey, RcLeagueCurrency>>
}

const LS_PREFIX = 'roller_toolkit_rc_league:'
const FRESH_MS = 10 * 60 * 1000

function readCache(league: string): RcLeagueStats | null {
  try {
    const v = JSON.parse(localStorage.getItem(LS_PREFIX + league) || 'null')
    return v?.currencies ? v : null
  } catch { return null }
}

export async function fetchRcLeague(league: string, signal?: AbortSignal): Promise<RcLeagueStats> {
  const res = await fetch(`/api/rc/league?league=${encodeURIComponent(league)}`, { signal })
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
