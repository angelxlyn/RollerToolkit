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
      : 'Couldn\'t load league stats right now. Try Refresh in a moment, or paste the stats.')
  }
  if (!res.ok) throw new Error(body.error || 'Couldn\'t load league stats right now. Try Refresh in a moment, or paste the stats.')
  try { localStorage.setItem(LS_PREFIX + league, JSON.stringify(body)) } catch { /* storage full */ }
  return body as RcLeagueStats
}

/** what our server has saved for a league, however old; never makes it ask RollerCoin. null when there's nothing */
async function fetchSavedLeague(league: string): Promise<RcLeagueStats | null> {
  try {
    const res = await fetch(`/api/rollercoin/league?league=${encodeURIComponent(league)}&stored=1`)
    if (!res.ok) return null
    const body = await res.json()
    if (!body?.currencies) return null
    try { localStorage.setItem(LS_PREFIX + league, JSON.stringify(body)) } catch { /* storage full */ }
    return body as RcLeagueStats
  } catch { return null }
}
const QUIET_EVERY_MS = 10 * 60 * 1000

// Live stats older than this: when Earnings opens, the player refreshes or fetches a username, ask the server to
// collect new ones (the server collects at most every 5 minutes for the whole site)
const LIVE_STALE_MS = 5 * 60 * 1000
const ASK_EVERY_MS = 4 * 60 * 1000
const LS_ASKED = 'rollertoolkit_rc_collect_asked'
let collecting: Promise<boolean> | null = null
/** true when the server collected new live stats */
function askCollect(now = false): Promise<boolean> {
  if (collecting) return collecting
  try {
    if (!now && Date.now() - Number(localStorage.getItem(LS_ASKED) || 0) < ASK_EVERY_MS) return Promise.resolve(false)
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
  // the server is collecting new live stats (shown as loading until they're in)
  const [collectingNow, setCollectingNow] = useState(false)
  // when the server last collected new stats for this page (every league's rewards changed too: the page reloads them)
  const [collectedAt, setCollectedAt] = useState(0)
  /** ask the server to collect; when it did, load the new stats */
  const collect = useRef<(now?: boolean) => void>(() => {})
  // the league on screen now: a collection that started for another league (before a username fetch changed it)
  // must not put that league's stats here when it finishes
  const current = useRef(league)
  current.current = league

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
    if (!force && cached && Date.now() - new Date(cached.fetchedAt).getTime() < FRESH_MS) {
      if (isStale(cached)) collect.current()   // opened with old live stats (all leagues' rewards show too)
      return
    }
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setLoading(true)
    try {
      const fresh = await fetchRcLeague(league, c.signal)
      if (!c.signal.aborted) setData(fresh)
      // old (or only the daily average): have the server collect live stats, then show them
      // live stats old: collect new ones (opening: at most once per 10 minutes per browser; refresh / username: now)
      if (isStale(fresh)) collect.current(force)
    } catch (e) {
      // a cut-off request or no connection: a plain note (the raw browser error means nothing to a player)
      if (!c.signal.aborted) setError(e instanceof Error && /^(Couldn't|No live|Could not|League stats need)/.test(e.message) ? e.message : 'Couldn\'t load league stats right now. Try Refresh in a moment, or paste the stats.')
    } finally {
      if (!c.signal.aborted) setLoading(false)
    }
  }, [league])

  useEffect(() => {
    load()
    return () => ctrl.current?.abort()
  }, [load])

  // while the page is open (and shown): every 10 minutes, pick up newer stats that other visits or the scheduled run
  // saved. Reads our database only, so it adds nothing for RollerCoin
  useEffect(() => {
    if (!league) return
    const t = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      const saved = await fetchSavedLeague(league)
      if (!saved || current.current !== league) return
      setData(prev => {
        const newer = !prev?.capturedAt || (saved.capturedAt && new Date(saved.capturedAt).getTime() > new Date(prev.capturedAt).getTime())
        return newer ? saved : prev
      })
    }, QUIET_EVERY_MS)
    return () => clearInterval(t)
  }, [league])

  collect.current = (now = false) => {
    const p = askCollect(now)
    if (!collecting) return   // not asked (asked a moment ago): nothing to wait for
    setCollectingNow(true)
    p.then(async ok => {
      if (ok) setCollectedAt(Date.now())
      const on = current.current
      if (ok && on) {
        try {
          const fresh = await fetchRcLeague(on)
          if (current.current === on) setData(fresh)   // still the league on screen
        } catch { /* keep what's shown */ }
      }
    }).finally(() => setCollectingNow(false))
  }

  // never another league's stats under this league's name (a late answer for the league shown before)
  const shown = data && data.league && data.league.toUpperCase() !== league.toUpperCase() ? null : data
  return { data: shown, loading: loading || collectingNow, collecting: collectingNow, collectedAt, error, refresh: () => load(true) }
}
