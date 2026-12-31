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
/** the server's answer to "collect new live stats" (ok: it did) */
interface CollectAnswer { ok?: boolean; ran?: boolean; reason?: string; nextAt?: string }
let collecting: Promise<CollectAnswer> | null = null
function askCollect(now = false): Promise<CollectAnswer> {
  if (collecting) return collecting
  try {
    if (!now && Date.now() - Number(localStorage.getItem(LS_ASKED) || 0) < ASK_EVERY_MS) return Promise.resolve({ ran: false })
    localStorage.setItem(LS_ASKED, String(Date.now()))
  } catch { /* no storage: ask anyway */ }
  collecting = fetch('/api/rollercoin/league?collect=1')
    .then(r => r.json()).then(j => (j && typeof j === 'object' ? j as CollectAnswer : {})).catch(() => ({ ran: false, reason: 'offline' }))
    .finally(() => { collecting = null })
  return collecting
}
/** "0:14", "2:05": how long until a time */
const waitText = (at: number) => { const s = Math.max(1, Math.ceil((at - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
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
  // why a refresh / username fetch didn't bring new stats (shown under the status line; cleared on the next one)
  const [note, setNote] = useState<string | null>(null)
  // gone after 6 seconds
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 6_000)
    return () => clearTimeout(t)
  }, [note])
  // the league on screen now: a collection that started for another league (before a username fetch changed it)
  // must not put that league's stats here when it finishes
  const current = useRef(league)
  current.current = league

  // upToDateNote: say when the stats are already the newest (the refresh button; not a username fetch, which is about the profile)
  const load = useCallback(async (force = false, upToDateNote = force) => {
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
    setNote(null)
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
      // asked for new stats, but these are the newest RollerCoin allows yet: say so, and when it can read again
      else if (upToDateNote && !c.signal.aborted && fresh?.capturedAt) {
        setNote(`Already up to date: these stats are under 5 minutes old. New ones can be read in ${waitText(new Date(fresh.capturedAt).getTime() + LIVE_STALE_MS)}.`)
      }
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
    const reload = async (on: string) => {
      try {
        const fresh = await fetchRcLeague(on)
        if (current.current === on) setData(fresh)   // still the league on screen
      } catch { /* keep what's shown */ }
    }
    p.then(async answer => {
      const on = current.current
      if (answer.ok) {
        setCollectedAt(Date.now())
        if (on) await reload(on)
      } else if (!now) {
        // opened the page: nothing to say
      } else if (answer.reason === 'Already collecting.') {
        // another visit is reading RollerCoin right now: wait for it, then show what it got
        setNote('Fetching the latest stats…')
        await new Promise(r => setTimeout(r, 5000))
        if (on && current.current === on) { await reload(on); setNote(null) }
      } else if (answer.reason === 'Collected recently.' && answer.nextAt) {
        setNote(`RollerCoin was read less than 5 minutes ago (it's read at most every 5 minutes for everyone). New stats can be read in ${waitText(new Date(answer.nextAt).getTime())}.`)
        if (on) await reload(on)
      } else if (answer.reason === 'offline') {
        setNote("Couldn't reach the site's server just now: showing the saved stats. Try Refresh in a moment.")
      } else if (answer.ran === false && !answer.reason) {
        // asked a moment ago from this browser: nothing new to ask
      } else {
        setNote("RollerCoin didn't answer just now (it may be busy or in maintenance): showing the last saved stats. Try Refresh in a moment.")
      }
    }).finally(() => setCollectingNow(false))
  }

  // never another league's stats under this league's name (a late answer for the league shown before)
  const shown = data && data.league && data.league.toUpperCase() !== league.toUpperCase() ? null : data
  return { data: shown, loading: loading || collectingNow, collecting: collectingNow, collectedAt, error, note,
    /** the refresh button (says when the stats are already the newest) */
    refresh: () => load(true),
    /** after a username fetch: the same, without the "already up to date" note */
    refreshQuiet: () => load(true, false) }
}
