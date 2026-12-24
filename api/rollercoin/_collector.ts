/**
 * Live league stats, collected by the server with a RollerCoin login session the admin set up (see the
 * "Collector login" box in Admin → Block Settings). The leading underscore keeps Vercel from deploying this file
 * as its own endpoint; /api/rollercoin/league?collect=1 runs it.
 *
 *  - The session's refresh key is kept only in public.rc_collector (no policies: only this server reads it). It is
 *    never sent to a browser.
 *  - RollerCoin hands out a NEW refresh key on every renewal and the old one stops working, so the new one is saved
 *    before anything else.
 *  - At most one run every 30 minutes (a lock stops two at once): one renewal plus 22 league requests, two at a time.
 *  - Each run saves the stats like an admin upload: live stats, Block Rewards / Block Times, and those two in Google Sheets.
 */
import { createServiceSupabase } from './_supabase.js'
import { RC, mapLimit } from './_rollercoin.js'
import { LEAGUE_IDS } from './_leagueData.js'

const EVERY_MS = 30 * 60 * 1000      // collect at most this often
const LOCK_MS = 3 * 60 * 1000        // a run that died keeps the lock this long at most
const TIMEOUT_MS = 15 * 1000

/** RollerCoin currency code → our key, and how many of its smallest unit make one coin (same as src/lib/liveLeague.ts) */
const LIVE_CODES: Record<string, { key: string; scale: number }> = {
  RLT: { key: 'rlt', scale: 1e6 }, RST: { key: 'rst', scale: 1e6 }, HMT: { key: 'hmt', scale: 1e6 },
  SAT: { key: 'btc', scale: 1e10 }, LTC_SMALL: { key: 'ltc', scale: 1e8 }, BNB_SMALL: { key: 'bnb', scale: 1e10 },
  MATIC_SMALL: { key: 'pol', scale: 1e10 }, XRP_SMALL: { key: 'xrp', scale: 1e6 }, DOGE_SMALL: { key: 'doge', scale: 1e4 },
  ETH_SMALL: { key: 'eth', scale: 1e10 }, TRX_SMALL: { key: 'trx', scale: 1e10 }, SOL_SMALL: { key: 'sol', scale: 1e9 },
  ALGO_SMALL: { key: 'algo', scale: 1e6 }, USDT_SMALL: { key: 'usdt', scale: 1e6 },
}
type Live = { networkPowerGh: number; perBlock: number; blockTimeSec?: number; code: string }

function liveCurrencies(rows: any[]): Record<string, Live> {
  const out: Record<string, Live> = {}
  for (const row of rows) {
    const code = String(row?.currency ?? '')
    const known = LIVE_CODES[code]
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
    return { status: res.status, json }
  } finally {
    clearTimeout(timer)
  }
}

export interface CollectorStatus {
  hasLogin: boolean
  status: string            // 'none' | 'new' | 'ok' | 'expired' | 'error'
  lastOkAt: string | null
  lastRunAt: string | null
  lastError: string | null
  leagues: number | null    // how many leagues the last good run got
}

/** What the admin page shows. Never includes the key itself. */
export async function collectorStatus(): Promise<CollectorStatus> {
  const { data } = await createServiceSupabase().from('rc_collector')
    .select('refresh_token, status, last_ok_at, last_run_at, last_error, leagues_ok').eq('id', 1).maybeSingle()
  return {
    hasLogin: !!data?.refresh_token,
    status: data?.refresh_token ? String(data.status ?? 'new') : 'none',
    lastOkAt: data?.last_ok_at ?? null, lastRunAt: data?.last_run_at ?? null,
    lastError: data?.last_error ?? null, leagues: data?.leagues_ok ?? null,
  }
}

export interface CollectResult { ran: boolean; ok?: boolean; leagues?: number; reason?: string }

export async function collectLiveStats({ force = false } = {}): Promise<CollectResult> {
  const sb = createServiceSupabase()
  const now = Date.now()
  const { data: row, error } = await sb.from('rc_collector').select('*').eq('id', 1).maybeSingle()
  if (error) return { ran: false, reason: 'The rc_collector table is missing: run the new part of supabase/schema.sql.' }
  if (!row?.refresh_token) return { ran: false, reason: 'No collector login set.' }
  if (row.status === 'expired') return { ran: false, reason: 'The collector login expired. Set a new one in the admin page.' }
  if (row.lock_until && new Date(row.lock_until).getTime() > now) return { ran: false, reason: 'Already collecting.' }
  if (!force && row.last_run_at && now - new Date(row.last_run_at).getTime() < EVERY_MS) return { ran: false, reason: 'Collected recently.' }

  // claim the run: only if nobody changed the row since we read it (two visitors at once: one wins)
  const runId = `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`
  let claim = sb.from('rc_collector').update({ run_id: runId, lock_until: new Date(now + LOCK_MS).toISOString(), last_run_at: new Date(now).toISOString() }).eq('id', 1)
  claim = row.run_id ? claim.eq('run_id', row.run_id) : claim.is('run_id', null)
  const { data: claimed } = await claim.select('id')
  if (!claimed?.length) return { ran: false, reason: 'Already collecting.' }

  const finish = async (fields: Record<string, unknown>) => {
    await sb.from('rc_collector').update({ ...fields, lock_until: null, updated_at: new Date().toISOString() }).eq('id', 1).eq('run_id', runId)
  }

  // 1. renew the login. The answer carries a new refresh key; the old one stops working, so save it first
  let access: string
  try {
    const r = await rcRequest('/api/auth/refresh', { method: 'POST', body: { platform: 'web', refresh_token: row.refresh_token } })
    const next = r.json?.data
    if (!r.json || !next?.access_token || !next?.refresh_token) {
      // RollerCoin said no (the key was used elsewhere, logged out, or expired): a new login is needed
      const refused = !!r.json && r.status >= 400 && r.status < 500
      await finish({ status: refused ? 'expired' : 'error', last_error: refused ? `RollerCoin refused the login (${r.status}).` : `RollerCoin didn't answer the login renewal (${r.status}).` })
      return { ran: true, ok: false, reason: refused ? 'Login expired.' : 'RollerCoin unreachable.' }
    }
    access = next.access_token
    const { error: saveErr } = await sb.from('rc_collector').update({ refresh_token: next.refresh_token }).eq('id', 1).eq('run_id', runId)
    if (saveErr) {
      await finish({ status: 'expired', last_error: 'Could not save the renewed login; set it again.' })
      return { ran: true, ok: false, reason: 'Could not save the renewed login.' }
    }
  } catch (e) {
    await finish({ status: 'error', last_error: `Login renewal failed: ${e instanceof Error ? e.message : e}` })
    return { ran: true, ok: false, reason: 'Login renewal failed.' }
  }

  // 2. every league's stats, two at a time with a short pause
  const capturedAt = new Date().toISOString()
  const leagues: Record<string, Record<string, Live>> = {}
  const failed: string[] = []
  await mapLimit(Object.entries(LEAGUE_IDS), 2, async ([name, id]) => {
    try {
      const r = await rcRequest(`/api/league/league-power-distribution-info?league_id=${id}`, { token: access })
      const rows = Array.isArray(r.json?.data) ? r.json.data : []
      const cur = r.json?.success ? liveCurrencies(rows) : {}
      if (Object.keys(cur).length) leagues[name] = cur; else failed.push(name)
    } catch { failed.push(name) }
    await new Promise(res => setTimeout(res, 250))
  })
  const count = Object.keys(leagues).length
  if (!count) {
    await finish({ status: 'error', last_error: 'Logged in, but RollerCoin returned no league stats.' })
    return { ran: true, ok: false, reason: 'No league stats.' }
  }

  // 3. save them like an admin upload: live stats, plus the same rewards / block times (and a note when a reward changed)
  const nowIso = new Date().toISOString()
  await sb.from('league_live_stats').upsert(
    Object.entries(leagues).map(([league, currencies]) => ({ league, currencies, captured_at: capturedAt, updated_at: nowIso, basis: 'live' })),
    { onConflict: 'league' })
  try {
    const { data: before } = await sb.from('block_rewards').select('*')
    const old = new Map((before ?? []).map((r: Record<string, unknown>) => [String(r.league), r]))
    const changes: { league: string; currency: string; previous: number; next: number }[] = []
    const rewardsOut: Record<string, Record<string, number>> = {}, timesOut: Record<string, Record<string, number>> = {}
    for (const [league, currencies] of Object.entries(leagues)) {
      const rewards: Record<string, number> = {}, times: Record<string, number> = {}
      for (const [key, c] of Object.entries(currencies)) {
        rewards[key] = c.perBlock
        if (c.blockTimeSec) times[key] = c.blockTimeSec
        const prev = old.get(league)?.[key]
        if (prev == null || prev === '') continue
        const p = Number(prev)
        if (Number.isFinite(p) && Math.abs(p - c.perBlock) > Math.max(1e-12, Math.abs(p) * 1e-9)) changes.push({ league, currency: key, previous: p, next: c.perBlock })
      }
      rewardsOut[league] = rewards; timesOut[league] = times
      await sb.from('block_rewards').update({ ...rewards, updated_at: nowIso }).eq('league', league)
      if (Object.keys(times).length) await sb.from('block_times').update({ ...times, updated_at: nowIso }).eq('league', league)
    }
    // only a real reward change is worth a history line (the calculator shows those to users)
    if (changes.length) {
      await sb.from('change_history').insert({
        table_name: 'block_rewards', action: 'live_upload', record_id: 'all_leagues', record_name: 'Live league stats (collector)',
        changes: { captured_at: capturedAt, reward_changes: changes, block_rewards: rewardsOut, block_times: timesOut }, changed_by: 'collector',
      })
    }
  } catch { /* the live stats are saved; rewards / times catch up next run */ }

  // the same rewards / times to Google Sheets (loaded only now: it's big, and most visits never collect)
  let sheetsFailed: string[] = []
  try {
    const { pushBlocksToSheets } = await import('../sheets/push.js')
    sheetsFailed = await pushBlocksToSheets(sb)
  } catch (e) {
    console.error('collector: Sheets push failed', e instanceof Error ? e.message : e)
    sheetsFailed = ['block_rewards', 'block_times']
  }

  const notes = [failed.length && `Missing: ${failed.join(', ')}`, sheetsFailed.length && `Google Sheets not updated (${sheetsFailed.join(', ')})`].filter(Boolean)
  await finish({ status: 'ok', last_ok_at: capturedAt, last_error: notes.length ? notes.join(' · ') : null, leagues_ok: count })
  return { ran: true, ok: true, leagues: count }
}
