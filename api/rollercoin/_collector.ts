/**
 * The collector: the server reading RollerCoin with a login session the admin set up (see the "Collector login" box in
 * Admin → Block Settings). The leading underscore keeps Vercel from deploying this file as its own endpoint;
 * /api/rollercoin/league runs it (?collect=1, ?rc=<path> for admins, ?collect=quests for the daily schedule).
 *
 *  - The session's refresh key is kept only in public.rc_collector (no policies: only this server reads it). It is
 *    never sent to a browser.
 *  - RollerCoin hands out a NEW refresh key on every renewal and the old one stops working, so the new one is saved
 *    before anything else, and only one renewal runs at a time. The short-lived login it gives is reused until it
 *    nearly expires.
 *  - Live league stats: at most one run every 5 minutes (a lock stops two at once): 22 league requests, six at a time.
 *    Each run saves them like an admin upload: live stats, Block Rewards / Block Times, and those two in Google Sheets.
 */
import { createServiceSupabase } from './_supabase.js'
import { RC, mapLimit } from './_rollercoin.js'
import { parseBonusQuest } from './_quests.js'
// the currency list (RollerCoin code → our key and scale), and block rewards / times
import { loadCurrencies, liveCodesOf, readBlocks, saveBlocks, saveBlockPairs, loadLeagueIds } from '../_gameData.js'

const EVERY_MS = 5 * 60 * 1000       // collect league stats at most this often
const LOCK_MS = 3 * 60 * 1000        // a run that died keeps the lock this long at most
const TIMEOUT_MS = 15 * 1000

/**
 * Keep work going after the reply is sent. On Vercel this is the function's waitUntil (the same hook the
 * @vercel/functions package uses, reached without adding the package); elsewhere (local dev) the work just runs on.
 */
function afterReply(work: Promise<unknown>) {
  const ctx = (globalThis as any)[Symbol.for('@vercel/request-context')]?.get?.()
  const guarded = work.catch(e => console.error('collector: background work failed', e instanceof Error ? e.message : e))
  if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(guarded)
}

type Live = { networkPowerGh: number; perBlock: number; blockTimeSec?: number; code: string }

function liveCurrencies(rows: any[], codes: Record<string, { key: string; scale: number }>): Record<string, Live> {
  const out: Record<string, Live> = {}
  for (const row of rows) {
    const code = String(row?.currency ?? '')
    const known = codes[code]
    const power = Number(row?.total_power ?? row?.total_block_power)
    const payout = Number(row?.block_payout)
    if (!known || !Number.isFinite(power) || power < 0 || !Number.isFinite(payout)) continue
    const seconds = Number(row?.last_block_duration)
    out[known.key] = { networkPowerGh: power, perBlock: payout / known.scale, code, ...(seconds > 0 ? { blockTimeSec: seconds } : {}) }
  }
  return out
}

async function rcRequest(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'RollerToolkit/2.0 (league stats)' }
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'
    if (init.token) headers.Authorization = `Bearer ${init.token}`
    const res = await fetch(`${RC}${path}`, {
      method: init.method ?? 'GET', headers, signal: ctrl.signal,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    })
    const text = await res.text()
    let json: any = null
    try { json = JSON.parse(text) } catch { /* not JSON: a Cloudflare page, maintenance… */ }
    return { status: res.status, json, text }
  } finally {
    clearTimeout(timer)
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
/** when a RollerCoin login (a JWT) expires; unknown: in 4 minutes */
function expiresAt(jwt: string): number {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
    if (Number(payload?.exp) > 0) return Number(payload.exp) * 1000
  } catch { /* not a JWT */ }
  return Date.now() + 4 * 60 * 1000
}

/**
 * A valid RollerCoin login for the collector: the saved one while it has over a minute left, otherwise a renewal.
 * Only one renewal runs at a time (the key changes with each); others wait for it and use its result.
 */
export async function collectorToken(): Promise<{ token: string } | { error: string; expired?: boolean }> {
  const sb = createServiceSupabase()
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data: row, error } = await sb.from('rc_collector').select('*').eq('id', 1).maybeSingle()
    if (error) return { error: 'The rc_collector table is missing columns: run the new part of supabase/schema.sql.' }
    if (!row?.refresh_token) return { error: 'No collector login set.' }
    if (row.status === 'expired') return { error: 'The collector login expired. Set a new one in the admin page.', expired: true }
    const now = Date.now()
    if (row.access_token && row.access_expires_at && new Date(row.access_expires_at).getTime() - now > 60 * 1000) return { token: row.access_token }
    if (row.renew_lock_until && new Date(row.renew_lock_until).getTime() > now) { await sleep(1500); continue }   // someone is renewing

    // renew: claim it first (only if nobody changed the row since we read it)
    const renewId = `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`
    let claim = sb.from('rc_collector').update({ renew_id: renewId, renew_lock_until: new Date(now + 60 * 1000).toISOString() }).eq('id', 1)
    claim = row.renew_id ? claim.eq('renew_id', row.renew_id) : claim.is('renew_id', null)
    const { data: claimed } = await claim.select('id')
    if (!claimed?.length) { await sleep(800); continue }

    try {
      const r = await rcRequest('/api/auth/refresh', { method: 'POST', body: { platform: 'web', refresh_token: row.refresh_token } })
      const next = r.json?.data
      if (!r.json || !next?.access_token || !next?.refresh_token) {
        // RollerCoin said no (the key was used elsewhere, logged out, or expired): a new login is needed
        const refused = !!r.json && r.status >= 400 && r.status < 500
        await sb.from('rc_collector').update({
          status: refused ? 'expired' : 'error', renew_lock_until: null, updated_at: new Date().toISOString(),
          last_error: refused ? `RollerCoin refused the login (${r.status}).` : `RollerCoin didn't answer the login renewal (${r.status}).`,
        }).eq('id', 1).eq('renew_id', renewId)
        return { error: refused ? 'The collector login expired.' : 'RollerCoin is unreachable right now.', expired: refused }
      }
      // the new key first: the old one no longer works
      let { error: saveErr } = await sb.from('rc_collector').update({
        refresh_token: next.refresh_token, access_token: next.access_token, access_expires_at: new Date(expiresAt(next.access_token)).toISOString(),
        renew_lock_until: null, updated_at: new Date().toISOString(),
      }).eq('id', 1).eq('renew_id', renewId)
      // the newer columns not added yet (schema.sql not run): at least keep the new key
      if (saveErr) ({ error: saveErr } = await sb.from('rc_collector').update({ refresh_token: next.refresh_token, updated_at: new Date().toISOString() }).eq('id', 1))
      if (saveErr) {
        await sb.from('rc_collector').update({ status: 'expired', last_error: 'Could not save the renewed login; set it again.' }).eq('id', 1)
        return { error: 'Could not save the renewed login.', expired: true }
      }
      return { token: next.access_token }
    } catch (e) {
      await sb.from('rc_collector').update({ renew_lock_until: null, status: 'error', last_error: `Login renewal failed: ${e instanceof Error ? e.message : e}` }).eq('id', 1).eq('renew_id', renewId)
      return { error: 'Login renewal failed.' }
    }
  }
  return { error: 'The collector is busy; try again in a moment.' }
}

/** GET a RollerCoin path with the collector's login; one retry with a fresh login if RollerCoin says it's not valid */
export async function rcGetAuthed(path: string) {
  const t = await collectorToken()
  if ('error' in t) return { ok: false as const, error: t.error }
  let r = await rcRequest(path, { token: t.token })
  if (r.status === 401) {
    await createServiceSupabase().from('rc_collector').update({ access_token: null, access_expires_at: null }).eq('id', 1)
    const t2 = await collectorToken()
    if ('error' in t2) return { ok: false as const, error: t2.error }
    r = await rcRequest(path, { token: t2.token })
  }
  if (!r.json) return { ok: false as const, error: `RollerCoin answered ${r.status} without data.` }
  return { ok: true as const, status: r.status, json: r.json, text: r.text }
}

export interface CollectorStatus {
  hasLogin: boolean
  status: string            // 'none' | 'new' | 'ok' | 'expired' | 'error'
  lastOkAt: string | null
  lastRunAt: string | null
  lastError: string | null
  leagues: number | null    // how many leagues the last good run got
  questAt: string | null    // when the daily quest was last collected
  minersAt: string | null   // when the evening run last found new miners
  eventsAt: string | null   // when it last saved an event
  ownedBasic: number | null; ownedMerge: number | null   // the collector account's miner counts (new miners are listed after them)
  recipesAt: string | null  // when it last found new merge recipes
}

/** What the admin page shows. Never includes the keys. */
export async function collectorStatus(): Promise<CollectorStatus> {
  const sb = createServiceSupabase()
  let { data, error } = await sb.from('rc_collector')
    .select('refresh_token, status, last_ok_at, last_run_at, last_error, leagues_ok, quest_at, miners_at, events_at, owned_basic, owned_merge, recipes_at').eq('id', 1).maybeSingle()
  // before quest_at is added (schema.sql not run yet)
  if (error) ({ data } = await sb.from('rc_collector').select('refresh_token, status, last_ok_at, last_run_at, last_error, leagues_ok').eq('id', 1).maybeSingle() as any)
  return {
    hasLogin: !!data?.refresh_token,
    status: data?.refresh_token ? String(data.status ?? 'new') : 'none',
    lastOkAt: data?.last_ok_at ?? null, lastRunAt: data?.last_run_at ?? null,
    lastError: data?.last_error ?? null, leagues: data?.leagues_ok ?? null, questAt: (data as any)?.quest_at ?? null, minersAt: (data as any)?.miners_at ?? null, eventsAt: (data as any)?.events_at ?? null, ownedBasic: (data as any)?.owned_basic ?? null, ownedMerge: (data as any)?.owned_merge ?? null, recipesAt: (data as any)?.recipes_at ?? null,
  }
}

export interface CollectResult { ran: boolean; ok?: boolean; leagues?: number; reason?: string; nextAt?: string }

export async function collectLiveStats({ force = false } = {}): Promise<CollectResult> {
  const sb = createServiceSupabase()
  const now = Date.now()
  const { data: row, error } = await sb.from('rc_collector').select('*').eq('id', 1).maybeSingle()
  if (error) return { ran: false, reason: 'The rc_collector table is missing: run the new part of supabase/schema.sql.' }
  if (!row?.refresh_token) return { ran: false, reason: 'No collector login set.' }
  if (row.status === 'expired') return { ran: false, reason: 'The collector login expired. Set a new one in the admin page.' }
  if (row.lock_until && new Date(row.lock_until).getTime() > now) return { ran: false, reason: 'Already collecting.' }
  if (!force && row.last_run_at && now - new Date(row.last_run_at).getTime() < EVERY_MS) {
    // nextAt: when the next read can happen (the page tells the player)
    return { ran: false, reason: 'Collected recently.', nextAt: new Date(new Date(row.last_run_at).getTime() + EVERY_MS).toISOString() }
  }

  // claim the run: only if nobody changed the row since we read it (two visitors at once: one wins)
  const runId = `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`
  let claim = sb.from('rc_collector').update({ run_id: runId, lock_until: new Date(now + LOCK_MS).toISOString(), last_run_at: new Date(now).toISOString() }).eq('id', 1)
  claim = row.run_id ? claim.eq('run_id', row.run_id) : claim.is('run_id', null)
  const { data: claimed } = await claim.select('id')
  if (!claimed?.length) return { ran: false, reason: 'Already collecting.' }

  const finish = async (fields: Record<string, unknown>) => {
    await sb.from('rc_collector').update({ ...fields, lock_until: null, updated_at: new Date().toISOString() }).eq('id', 1).eq('run_id', runId)
  }

  // what the run needs from the database, read while it logs in (each read from here costs ~0.75 s, so side by side)
  const prep = Promise.all([loadCurrencies(sb), loadLeagueIds(sb), readBlocks(sb).catch(() => null)])

  // 1. a login
  const t = await collectorToken()
  if ('error' in t) {
    await finish(t.expired ? {} : { status: 'error', last_error: t.error })
    return { ran: true, ok: false, reason: t.error }
  }
  const access = t.token

  // 2. every league's stats, six at a time (22 leagues: about four rounds)
  const capturedAt = new Date().toISOString()
  const leagues: Record<string, Record<string, Live>> = {}
  const failed: string[] = []
  const [list, leagueIds, blocks] = await prep
  const codes = liveCodesOf(list)
  await mapLimit(Object.entries(leagueIds), 6, async ([name, id]) => {
    try {
      const r = await rcRequest(`/api/league/league-power-distribution-info?league_id=${encodeURIComponent(id)}`, { token: access })
      const rows = Array.isArray(r.json?.data) ? r.json.data : []
      const cur = r.json?.success ? liveCurrencies(rows, codes) : {}
      if (Object.keys(cur).length) leagues[name] = cur; else failed.push(name)
    } catch { failed.push(name) }
  })
  const count = Object.keys(leagues).length
  if (!count) {
    await finish({ status: 'error', last_error: 'Logged in, but RollerCoin returned no league stats.' })
    return { ran: true, ok: false, reason: 'No league stats.' }
  }

  // 3. save them like an admin upload: live stats, plus the same rewards / block times (and a note when a reward changed)
  const nowIso = new Date().toISOString()
  let rewardsChanged = false
  // started now (a Supabase query only runs once something waits for it), and waited for once
  const liveSaved = Promise.resolve(sb.from('league_live_stats').upsert(
    Object.entries(leagues).map(([league, currencies]) => ({ league, currencies, captured_at: capturedAt, updated_at: nowIso, basis: 'live' })),
    { onConflict: 'league' }))
  try {
    const before = blocks?.rewards ?? (await readBlocks(sb)).rewards
    const old = new Map(Object.entries(before).map(([league, values]) => [league.toUpperCase(), values as Record<string, unknown>]))
    const changes: { league: string; currency: string; previous: number; next: number }[] = []
    const rewardsOut: Record<string, Record<string, number>> = {}, timesOut: Record<string, Record<string, number>> = {}
    for (const [league, currencies] of Object.entries(leagues)) {
      const rewards: Record<string, number> = {}, times: Record<string, number> = {}
      for (const [key, c] of Object.entries(currencies)) {
        rewards[key] = c.perBlock
        if (c.blockTimeSec) times[key] = c.blockTimeSec
        const prev = old.get(league.toUpperCase())?.[key]
        if (prev == null || prev === '') continue
        const p = Number(prev)
        if (Number.isFinite(p) && Math.abs(p - c.perBlock) > Math.max(1e-12, Math.abs(p) * 1e-9)) changes.push({ league, currency: key, previous: p, next: c.perBlock })
      }
      rewardsOut[league] = rewards; timesOut[league] = times
    }
    // every league's rewards and times in one write, side by side with the live stats
    if (blocks) await Promise.all([liveSaved, saveBlockPairs(sb, blocks.leagues, list, rewardsOut, timesOut, blocks.times, nowIso)])
    else { await liveSaved; await saveBlocks(sb, 'rewards', rewardsOut, nowIso); await saveBlocks(sb, 'times', timesOut, nowIso) }
    rewardsChanged = changes.length > 0
    // only a real reward change is worth a history line (the calculator shows those to users)
    if (changes.length) {
      await sb.from('change_history').insert({
        table_name: 'block_rewards', action: 'live_upload', record_id: 'all_leagues', record_name: 'Live league stats (collector)',
        changes: { captured_at: capturedAt, reward_changes: changes, block_rewards: rewardsOut, block_times: timesOut }, changed_by: 'collector',
      })
    }
  } catch { await liveSaved; /* the live stats are saved; rewards / times catch up next run */ }

  const missing = failed.length ? `Missing: ${failed.join(', ')}` : null
  await finish({ status: 'ok', last_ok_at: capturedAt, last_error: missing, leagues_ok: count })

  // the same rewards / times to Google Sheets, only when a reward changed, and after the reply: the site already has
  // the new stats, so nobody waits for Sheets (the slowest part; loaded only then, it's big). Block times alone drift a
  // little every run and catch up with the next reward change.
  if (rewardsChanged) afterReply((async () => {
    let sheetsFailed: string[]
    try {
      const { pushBlocksToSheets } = await import('../sheets/push.js')
      sheetsFailed = await pushBlocksToSheets(sb)
    } catch (e) {
      console.error('collector: Sheets push failed', e instanceof Error ? e.message : e)
      sheetsFailed = ['block_rewards', 'block_times']
    }
    if (sheetsFailed.length) await sb.from('rc_collector')
      .update({ last_error: [missing, `Google Sheets not updated (${sheetsFailed.join(', ')})`].filter(Boolean).join(' · ') }).eq('id', 1)
  })())
  return { ran: true, ok: true, leagues: count }
}

/**
 * Today's daily bonus quest. Scheduled at the 00:00 UTC reset (8 AM in UTC+8) and every 5 minutes after it until
 * 01:00, since RollerCoin is sometimes late: once today's is saved, the later runs stop before asking RollerCoin.
 * Saved like the admin's paste. RollerCoin's answer has the collector account's own quest progress too: only the
 * shared bonus quest is kept.
 */
export async function collectDailyQuest(): Promise<{ ok: boolean; reason?: string; title?: string; endDate?: string; already?: boolean }> {
  const sb = createServiceSupabase()
  // today's already saved (by an earlier run or the admin): nothing to ask RollerCoin
  const { data: today } = await sb.from('daily_bonus_quests').select('end_date').gt('end_date', new Date().toISOString()).limit(1).maybeSingle()
  if (today) return { ok: true, already: true, endDate: today.end_date }
  const r = await rcGetAuthed('/api/quests/tasks?type=daily')
  if (!r.ok) return { ok: false, reason: r.error }
  let parsed
  try { parsed = parseBonusQuest(r.text) } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : 'Could not read the quests.' } }
  if (new Date(parsed.endDate).getTime() <= Date.now()) return { ok: false, reason: 'RollerCoin still has yesterday\'s quests; try again in a few minutes.' }
  const { data: have } = await sb.from('daily_bonus_quests').select('end_date').eq('end_date', parsed.endDate).maybeSingle()
  if (!have) {
    const { error } = await sb.from('daily_bonus_quests').upsert({ end_date: parsed.endDate, bonus: parsed.bonus, updated_at: new Date().toISOString() }, { onConflict: 'end_date' })
    if (error) return { ok: false, reason: error.message }
    await sb.from('change_history').insert({ table_name: 'daily_bonus_quests', action: 'update', record_id: parsed.endDate, record_name: parsed.bonus.title, changed_by: 'collector' })
  }
  await sb.from('rc_collector').update({ quest_at: new Date().toISOString() }).eq('id', 1)
  return { ok: true, title: parsed.bonus.title, endDate: parsed.endDate }
}

/** RollerCoin paths an admin can fetch with the collector's login (GET only): the ones the admin pages read */
const ADMIN_PATHS = [
  /^\/api\/quests\/tasks\?type=daily$/,
  /^\/api\/tournament(\/tasks|\/all-rewards)?$/,
  /^\/api\/progression-event\/(progression-event|progression-tasks|progression-multiplier-tasks)(\?[\w=&-]*)?$/,
  /^\/api\/events\/spin-event\/(tasks-list|progress|config)$/,
  /^\/api\/game\/banners$/,
  /^\/api\/events\/config(\?[\w=&-]*)?$/,
  /^\/api\/market\/voting-offers\/list(\?[\w=&-]*)?$/,
  /^\/api\/storage\/collection\/items\?[\w=&-]+$/,
  /^\/api\/forge\/crafting-list\?[\w=&-]+$/,
  /^\/api\/league\/league-power-distribution-info\?league_id=[a-f0-9]{24}$/,
]
export const adminPathAllowed = (p: string) => ADMIN_PATHS.some(re => re.test(p))
