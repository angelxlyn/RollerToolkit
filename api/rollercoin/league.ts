import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getLeagueData, LEAGUE_IDS } from './_leagueData.js'
import { createServiceSupabase } from './_supabase.js'

/**
 * GET /api/rollercoin/league?league=DIAMOND%20III
 *
 * Returns public RollerCoin league statistics. Supabase block settings are
 * refreshed separately by the daily all-league sync.
 */

const CACHE_MS = 10 * 60 * 1000
const cache = new Map<string, { at: number; body: unknown }>()
/** Live stats an admin uploaded are used while they are younger than this */
const LIVE_MAX_AGE_MS = 6 * 60 * 60 * 1000

async function liveSnapshot(league: string, leagueId: string) {
  try {
    const { data, error } = await createServiceSupabase()
      .from('league_live_stats').select('currencies, captured_at').eq('league', league).maybeSingle()
    if (error || !data?.captured_at) return null
    if (Date.now() - new Date(data.captured_at).getTime() > LIVE_MAX_AGE_MS) return null
    const date = String(data.captured_at).slice(0, 10)
    const currencies = Object.fromEntries(Object.entries((data.currencies ?? {}) as Record<string, object>)
      .map(([key, c]) => [key, { ...c, date }]))
    if (Object.keys(currencies).length === 0) return null
    return { league, leagueId, date, basis: 'live', capturedAt: data.captured_at, fetchedAt: new Date().toISOString(), currencies }
  } catch {
    return null   // no Supabase here, or it's unreachable: use the daily average
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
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

  try {
    const { currencies, date } = await getLeagueData(league)
    if (Object.keys(currencies).length === 0) {
      return res.status(502).json({ error: 'RollerCoin returned no league data right now. Try again shortly, or paste the stats.' })
    }

    const fetchedAt = new Date().toISOString()
    const body = { league, leagueId, date, basis: 'daily-average', fetchedAt, currencies }
    cache.set(league, { at: Date.now(), body })
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(body)
  } catch (err) {
    console.error('rc/league lookup failed', league, err instanceof Error ? err.message : err)
    return res.status(502).json({ error: 'Could not reach RollerCoin right now. Try again shortly, or paste the stats.' })
  }
}
