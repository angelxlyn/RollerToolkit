import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { loadLeagueIds } from '../_gameData.js'
import { createServiceSupabase } from './_supabase.js'
import { collectLiveStats, collectorStatus, collectDailyQuest, rcGetAuthed, adminPathAllowed } from './_collector.js'
import { collectNewMiners } from './_rcMiners.js'
import { collectEvents } from './_rcEvents.js'
import { collectRecipes } from './_rcRecipes.js'
import { getAdminSupabaseClient } from '../sheets/_supabaseClient.js'
import { timingSafeEqual } from 'node:crypto'

/** the schedule's secret, compared in constant time (how long a wrong guess takes says nothing about the secret) */
function sameSecret(given: string | string[] | undefined, expected: string): boolean {
  if (!expected || typeof given !== 'string') return false
  const a = Buffer.from(given), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * GET /api/rollercoin/league?league=DIAMOND%20III
 *
 * Returns the league's live RollerCoin statistics (what the collector saved). RollerCoin's per-day averages are no
 * longer used: at midnight UTC they can be a part-day figure and made correct live rewards look changed.
 *
 * GET ?collect=1          collect every league's live stats with the admin's collector login (at most every 15 min;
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  res.setHeader('Cache-Control', 'no-store')
  if (req.query.collector === 'status') {
    // admins only: its last error and counts are for the admin pages
    try { await getAdminSupabaseClient(req) } catch { return res.status(401).json({ hasLogin: false, status: 'none' }) }
    try { return res.status(200).json(await collectorStatus()) } catch { return res.status(200).json({ hasLogin: false, status: 'none' }) }
  }
  const isCron = sameSecret(req.headers.authorization, process.env.CRON_SECRET ? `Bearer ${process.env.CRON_SECRET}` : '')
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
        // RollerCoin often lists a new miner's merge rarities later than the miner itself: while a miner added in the last
        // two weeks has a recipe for a rarity it has no power for yet, the run isn't done (the next tries look again)
        const { data: recent } = await sb.from('miners').select('recipes, uncommon_power, rare_power, epic_power, legendary_power, unreal_power')
          .gte('created_at', new Date(Date.now() - 14 * 86400 * 1000).toISOString()).is('deleted_at', null)
        const waiting = (recent ?? []).some((m: any) => m.recipes && ['uncommon', 'rare', 'epic', 'legendary', 'unreal'].some(r => m.recipes[r] && m[`${r}_power`] == null))
        const minersDone = !waiting && c?.miners_at && Date.now() - new Date(c.miners_at).getTime() < 2 * 3600 * 1000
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
        // every try until 11:30: each type stops once saved (collectEvents skips those: only the public schedule is asked
        // again), so a type that starts late (a progression after the race) is still caught
        const events = await collectEvents()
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
  // the league's id (the leagues table: admin / Leagues sheet) and its saved stats, read side by side (each read from
  // here costs ~0.75 s)
  const stored = req.query.stored === '1'
  const [ids, saved] = await Promise.all([loadLeagueIds(createServiceSupabase()), liveSnapshot(league, '', stored)])
  const leagueId = ids[league]
  if (!leagueId) return res.status(400).json({ error: `Unknown league "${req.query.league ?? ''}".` })

  // ?stored=1: only what's saved, however old; never asks RollerCoin (an open Earnings page checks this now and then,
  // to follow stats other visits collected)
  if (stored) {
    res.setHeader('Cache-Control', 'no-store')
    return saved ? res.status(200).json({ ...saved, leagueId }) : res.status(404).json({ error: 'No saved stats for this league.' })
  }

  // the newest live stats an admin uploaded, if recent enough
  const live = saved && { ...saved, leagueId }
  if (live) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(live)
  }

  // not recent: collect now (at most every 5 minutes site-wide), then the newest live stats however old
  try { await collectLiveStats() } catch { /* the collector is down: use what's saved */ }
  const fresh = (await liveSnapshot(league, leagueId)) ?? (await liveSnapshot(league, leagueId, true))
  if (fresh && fresh.basis === 'live') {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(fresh.capturedAt && Date.now() - new Date(fresh.capturedAt).getTime() > LIVE_MAX_AGE_MS ? { ...fresh, stale: true } : fresh)
  }
  return res.status(502).json({ error: 'No live stats for this league right now. Try again shortly, or paste the stats.' })
}
