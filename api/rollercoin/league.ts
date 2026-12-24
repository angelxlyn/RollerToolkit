import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { getLeagueData, LEAGUE_IDS } from './_leagueData.js'
import { createServiceSupabase } from './_supabase.js'
import { collectLiveStats, collectorStatus } from './_collector.js'
import { getAdminSupabaseClient } from '../sheets/_supabaseClient.js'

/**
 * GET /api/rollercoin/league?league=DIAMOND%20III
 *
 * Returns public RollerCoin league statistics. Supabase block settings are
 * refreshed separately by the daily all-league sync.
 *
 * GET ?collect=1          collect every league's live stats with the admin's collector login (at most every 30 min;
 *                         the earnings calculator asks for it in the background when its stats are old)
 * GET ?collect=1&force=1  the same right away (admins only)
 * GET ?collector=status   whether the collector login works (never the login itself)
 */

const CACHE_MS = 10 * 60 * 1000
const cache = new Map<string, { at: number; body: unknown }>()
/** Live stats an admin uploaded are used while they are younger than this */
const LIVE_MAX_AGE_MS = 6 * 60 * 60 * 1000

/**
 * The league's row in league_live_stats: an admin's upload (basis 'live'), or the last good daily average this server
 * saved (basis 'daily-average', kept for when RollerCoin can't be reached). anyAge: the fallback, any row however old;
 * otherwise only an admin's upload that's still recent.
 */
async function liveSnapshot(league: string, leagueId: string, anyAge = false) {
  try {
    const { data, error } = await createServiceSupabase()
      .from('league_live_stats').select('*').eq('league', league).maybeSingle()
    if (error || !data?.captured_at) return null
    const isLive = !data.basis || data.basis === 'live'
    if (!anyAge && (!isLive || Date.now() - new Date(data.captured_at).getTime() > LIVE_MAX_AGE_MS)) return null
    const date = String(data.captured_at).slice(0, 10)
    const currencies = Object.fromEntries(Object.entries((data.currencies ?? {}) as Record<string, object>)
      .map(([key, c]) => [key, { ...c, date }]))
    if (Object.keys(currencies).length === 0) return null
    return { league, leagueId, date, basis: isLive ? 'live' : 'daily-average', capturedAt: data.captured_at, fetchedAt: new Date().toISOString(), currencies }
  } catch {
    return null   // no Supabase here, or it's unreachable: use the daily average
  }
}

/**
 * Keep what was just fetched in Supabase, for when RollerCoin can't be reached. Newest wins: real-time stats
 * (basis 'live') always replace what's there; the daily average replaces anything except real-time stats that are
 * still recent (those are more exact).
 */
async function keepDailyCopy(league: string, currencies: Record<string, unknown>, basis: 'live' | 'daily-average' = 'daily-average') {
  try {
    const sb = createServiceSupabase()
    if (basis !== 'live') {
      const { data } = await sb.from('league_live_stats').select('*').eq('league', league).maybeSingle()
      const liveRecent = data && (!data.basis || data.basis === 'live') && Date.now() - new Date(data.captured_at).getTime() < LIVE_MAX_AGE_MS
      if (liveRecent) return
    }
    const strip = Object.fromEntries(Object.entries(currencies).map(([k, c]) => {
      const { date: _d, ...rest } = c as Record<string, unknown>
      return [k, rest]
    }))
    await sb.from('league_live_stats').upsert({ league, currencies: strip, captured_at: new Date().toISOString(), basis }, { onConflict: 'league' })
  } catch { /* no Supabase here, or the basis column isn't added yet: nothing kept */ }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  res.setHeader('Cache-Control', 'no-store')
  if (req.query.collector === 'status') {
    try { return res.status(200).json(await collectorStatus()) } catch { return res.status(200).json({ hasLogin: false, status: 'none' }) }
  }
  if (req.query.collect) {
    let force = false
    if (req.query.force) {
      try { await getAdminSupabaseClient(req); force = true } catch { return res.status(401).json({ error: 'Admins only.' }) }
    }
    try { return res.status(200).json(await collectLiveStats({ force })) } catch (e) {
      console.error('rc/league collect failed', e instanceof Error ? e.message : e)
      return res.status(200).json({ ran: false, reason: 'Collector unavailable.' })
    }
  }
  const league = String(req.query.league ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
  const leagueId = LEAGUE_IDS[league]
  if (!leagueId) return res.status(400).json({ error: `Unknown league "${req.query.league ?? ''}".` })

  // the newest live stats an admin uploaded, if recent enough
  const live = await liveSnapshot(league, leagueId)
  if (live) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(live)
  }

  const hit = cache.get(league)
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ ...(hit.body as Record<string, unknown>), cached: true })
  }

  // RollerCoin can't be reached (maintenance…): the last good copy this server kept, however old, else the newest
  // live stats an admin uploaded, however old
  const lastGood = async () => {
    if (hit) return { ...(hit.body as Record<string, unknown>), cached: true, stale: true }
    const old = await liveSnapshot(league, leagueId, true)
    return old ? { ...old, stale: true } : null
  }
  try {
    const { currencies, date } = await getLeagueData(league)
    if (Object.keys(currencies).length === 0) {
      const kept = await lastGood()
      if (kept) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json(kept) }
      return res.status(502).json({ error: 'RollerCoin returned no league data right now. Try again shortly, or paste the stats.' })
    }

    const fetchedAt = new Date().toISOString()
    const body = { league, leagueId, date, basis: 'daily-average', fetchedAt, currencies }
    cache.set(league, { at: Date.now(), body })
    await keepDailyCopy(league, currencies)
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(body)
  } catch (err) {
    console.error('rc/league lookup failed', league, err instanceof Error ? err.message : err)
    const kept = await lastGood()
    if (kept) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json(kept) }
    return res.status(502).json({ error: 'Could not reach RollerCoin right now. Try again shortly, or paste the stats.' })
  }
}
