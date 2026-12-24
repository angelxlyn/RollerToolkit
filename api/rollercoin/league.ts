import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { getLeagueData, LEAGUE_IDS } from './_leagueData.js'
import { createServiceSupabase } from './_supabase.js'
import { collectLiveStats, collectorStatus, collectDailyQuest, rcGetAuthed, adminPathAllowed } from './_collector.js'
import { collectNewMiners } from './_rcMiners.js'
import { collectEvents } from './_rcEvents.js'
import { collectRecipes } from './_rcRecipes.js'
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
 * GET ?collect=quests      today's daily bonus quest (with CRON_SECRET, or an admin)
 * GET ?collect=miners      add RollerCoin's new miners now (admins only; the evening schedule does it daily)
 * GET ?collect=events      save the running events now (admins only; the evening schedule does it daily)
 * GET ?collect=recipes     save RollerCoin's new merge recipes now (admins only; &full=1 reads every page)
 * GET ?collect=scheduled   the one schedule for everything timed (Supabase calls it every 5 minutes in RollerCoin's
 *                          update windows, with CRON_SECRET): 00:00–00:30 UTC (8 AM UTC+8) the daily quest;
 *                          15:00–15:30 UTC (11 PM UTC+8) new miners and events. Each part stops once it has today's data.
 * GET ?rc=<path>           an admin page's RollerCoin response, read with the collector's login (admins only; only
 *                          the paths the admin pages paste)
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
  const isCron = !!process.env.CRON_SECRET && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`
  const isAdmin = async () => { try { await getAdminSupabaseClient(req); return true } catch { return false } }
  if (req.query.rc) {
    const path = String(req.query.rc)
    if (!adminPathAllowed(path)) return res.status(400).json({ error: 'That RollerCoin address isn\'t one the admin pages read.' })
    if (!(await isAdmin())) return res.status(401).json({ error: 'Admins only.' })
    try {
      const r = await rcGetAuthed(path)
      return r.ok ? res.status(200).json({ ok: true, status: r.status, data: r.json }) : res.status(200).json({ ok: false, error: r.error })
    } catch (e) {
      return res.status(200).json({ ok: false, error: e instanceof Error ? e.message : 'Could not read RollerCoin.' })
    }
  }
  if (req.query.collect === 'scheduled') {
    if (!isCron && !(await isAdmin())) return res.status(401).json({ error: 'Unauthorized' })
    const nowD = new Date(), hour = nowD.getUTCHours(), minute = nowD.getUTCMinutes()
    // each window is the first 30 minutes of the hour (RollerCoin's update, plus retries if it's late); the backup run
    // at 01:10 UTC still checks the quest
    if (hour !== 1 && minute > 31) return res.status(200).json({ nothing: 'Outside the 30-minute window.' })
    try {
      if (hour === 0 || hour === 1) return res.status(200).json({ quests: await collectDailyQuest() })
      if (hour === 15) {
        // the evening updates (11 PM UTC+8). New miners: until a run finds some (RollerCoin can be late), then done for the day
        const sb = createServiceSupabase()
        const { data: c } = await sb.from('rc_collector').select('miners_at').eq('id', 1).maybeSingle()
        const minersDone = c?.miners_at && Date.now() - new Date(c.miners_at).getTime() < 2 * 3600 * 1000
        const miners = minersDone ? { skipped: 'already got today\'s new miners' } : await collectNewMiners()
        if ('added' in miners && miners.ok && (miners.added.length || miners.filled.length)) await sb.from('rc_collector').update({ miners_at: new Date().toISOString() }).eq('id', 1)
        // new merge recipes (after the miners, so a new miner's recipes find it): until a run finds some, then done
        const { data: cr } = await sb.from('rc_collector').select('recipes_at').eq('id', 1).maybeSingle()
        const recipesDone = cr?.recipes_at && Date.now() - new Date(cr.recipes_at).getTime() < 2 * 3600 * 1000
        const newMerges = 'newMerges' in miners ? miners.newMerges ?? 0 : 0
        const recipes = recipesDone ? { skipped: 'already got this evening\'s recipes' } : await collectRecipes({ newMerges })
        if ('added' in recipes && recipes.ok && recipes.added + recipes.changed > 0) await sb.from('rc_collector').update({ recipes_at: new Date().toISOString() }).eq('id', 1)
        // events: once a run this evening has saved a new one, the rest of the window is skipped (a type with no event
        // today just isn't there; the next evening looks again). Race, Puzzle, Progression are read once; Voting
        // again when its copy is over 2 hours old
        const { data: ce } = await sb.from('rc_collector').select('events_at').eq('id', 1).maybeSingle()
        const eventsDone = ce?.events_at && Date.now() - new Date(ce.events_at).getTime() < 2 * 3600 * 1000
        const events = eventsDone ? { skipped: 'already saved this evening\'s events' } : await collectEvents()
        if ('saved' in events && events.saved.some(x => x.isNew)) await sb.from('rc_collector').update({ events_at: new Date().toISOString() }).eq('id', 1)
        return res.status(200).json({ miners, recipes, events })
      }
      return res.status(200).json({ nothing: `Nothing scheduled at ${hour}:00 UTC.` })
    } catch (e) {
      return res.status(200).json({ ok: false, reason: e instanceof Error ? e.message : 'Collector unavailable.' })
    }
  }
  if (req.query.collect === 'miners') {
    if (!(await isAdmin())) return res.status(401).json({ error: 'Admins only.' })
    try {
      const r = await collectNewMiners({ full: req.query.full === '1' })
      // the admin's run counts too: the Auto Updates card shows when new miners were last found
      if (r.ok && (r.added.length || r.filled.length)) await createServiceSupabase().from('rc_collector').update({ miners_at: new Date().toISOString() }).eq('id', 1)
      return res.status(200).json(r)
    } catch (e) {
      return res.status(200).json({ ok: false, reason: e instanceof Error ? e.message : 'Collector unavailable.' })
    }
  }
  if (req.query.collect === 'recipes') {
    if (!(await isAdmin())) return res.status(401).json({ error: 'Admins only.' })
    try {
      const r = await collectRecipes({ full: req.query.full === '1' })
      if (r.ok && r.added + r.changed > 0) await createServiceSupabase().from('rc_collector').update({ recipes_at: new Date().toISOString() }).eq('id', 1)
      return res.status(200).json(r)
    } catch (e) {
      return res.status(200).json({ ok: false, reason: e instanceof Error ? e.message : 'Collector unavailable.' })
    }
  }
  if (req.query.collect === 'events') {
    if (!(await isAdmin())) return res.status(401).json({ error: 'Admins only.' })
    try {
      const events = await collectEvents()
      if (events.saved.length) await createServiceSupabase().from('rc_collector').update({ events_at: new Date().toISOString() }).eq('id', 1)
      return res.status(200).json(events)
    } catch (e) {
      return res.status(200).json({ ok: false, saved: [], skipped: [], errors: [], reason: e instanceof Error ? e.message : 'Collector unavailable.' })
    }
  }
  if (req.query.collect === 'quests') {
    if (!isCron && !(await isAdmin())) return res.status(401).json({ error: 'Unauthorized' })
    try { return res.status(200).json(await collectDailyQuest()) } catch (e) {
      return res.status(200).json({ ok: false, reason: e instanceof Error ? e.message : 'Collector unavailable.' })
    }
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
