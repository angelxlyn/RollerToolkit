/**
 * Game data the admin edits (admin page or Google Sheets), for the server functions (they can't import from src):
 *   currencies: the "currencies" table (BUILT_IN is only used when it can't be read)
 *   leagues: the "leagues" table (its id is RollerCoin's league id; LEAGUE_IDS when it can't be read)
 *   block rewards / times: one row per league and currency in "league_currency_data"
 * and the column lists of their sheets (Currencies, Leagues, Parts).
 */
import { LEAGUE_IDS } from './rollercoin/_leagueData.js'

export interface ServerCurrency { key: string; rc: string; scale: number }

export const BUILT_IN: ServerCurrency[] = [
  { key: 'rlt', rc: 'RLT', scale: 1e6 },
  { key: 'rst', rc: 'RST', scale: 1e6 },
  { key: 'btc', rc: 'SAT', scale: 1e10 },
  { key: 'ltc', rc: 'LTC_SMALL', scale: 1e8 },
  { key: 'bnb', rc: 'BNB_SMALL', scale: 1e10 },
  { key: 'pol', rc: 'MATIC_SMALL', scale: 1e10 },
  { key: 'xrp', rc: 'XRP_SMALL', scale: 1e6 },
  { key: 'doge', rc: 'DOGE_SMALL', scale: 1e4 },
  { key: 'eth', rc: 'ETH_SMALL', scale: 1e10 },
  { key: 'trx', rc: 'TRX_SMALL', scale: 1e10 },
  { key: 'sol', rc: 'SOL_SMALL', scale: 1e9 },
  { key: 'algo', rc: 'ALGO_SMALL', scale: 1e6 },
  { key: 'hmt', rc: 'HMT', scale: 1e6 },
  { key: 'usdt', rc: 'USDT_SMALL', scale: 1e6 },
]

/** the currency list, in its sort order (kept 5 minutes: each database read from a server function costs ~0.75 s) */
let cached: { at: number; list: ServerCurrency[] } | null = null
export async function loadCurrencies(sb: any): Promise<ServerCurrency[]> {
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.list
  try {
    const { data, error } = await sb.from('currencies').select('*').order('sort_order', { ascending: true })
    if (!error && data?.length) {
      const list = data.map((r: any) => {
        const base = BUILT_IN.find(c => c.key === r.id)
        const scale = Number(r.scale)
        return { key: String(r.id), rc: String(r.rc_code || base?.rc || ''), scale: scale > 0 ? scale : base?.scale ?? 1 }
      })
      cached = { at: Date.now(), list }
      return list
    }
  } catch { /* the table can't be read: the built-in list */ }
  return BUILT_IN
}

/** RollerCoin currency code → our key and scale */
export const liveCodesOf = (list: ServerCurrency[]): Record<string, { key: string; scale: number }> =>
  Object.fromEntries(list.filter(c => c.rc).map(c => [c.rc, { key: c.key, scale: c.scale }]))

/**
 * The collector's save: block rewards and times together in one write, for leagues and currency list it already has
 * (no extra reads). A currency without a new block time keeps the one it had (prevTimes).
 */
export async function saveBlockPairs(sb: any, leagues: LeagueInfo[], list: ServerCurrency[],
  rewards: Record<string, Record<string, number>>, times: Record<string, Record<string, number>>,
  prevTimes: Record<string, Record<string, number | null>>, nowIso: string) {
  const idOf = new Map(leagues.map(l => [l.name.toUpperCase(), l.id]))
  const known = new Set(list.map(cur => cur.key))
  const rows = Object.entries(rewards).flatMap(([league, values]) => {
    const leagueId = idOf.get(league.toUpperCase())
    if (!leagueId) return []
    return Object.entries(values).filter(([k, v]) => known.has(k) && Number.isFinite(v)).map(([currency, v]) => ({
      league_id: leagueId, currency_id: currency, block_reward: v,
      block_time_seconds: times[league]?.[currency] ?? prevTimes[league]?.[currency] ?? null, updated_at: nowIso,
    }))
  })
  if (!rows.length) return 0
  const { error } = await sb.from('league_currency_data').upsert(rows, { onConflict: 'league_id,currency_id' })
  if (error) throw new Error(error.message)
  return rows.length
}

/** a sheet column's letters (1 = A, 27 = AA) */
export function columnLetter(n: number): string {
  let s = ''
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

export type BlockKind = 'rewards' | 'times'
const COLUMN: Record<BlockKind, string> = { rewards: 'block_reward', times: 'block_time_seconds' }
export interface LeagueInfo { id: string; name: string; sort_order: number }

/** every league in order, with its block rewards and times (league name → currency → value) */
export async function readBlocks(sb: any): Promise<{ leagues: LeagueInfo[]; rewards: Record<string, Record<string, number | null>>; times: Record<string, Record<string, number | null>> }> {
  const [l, d] = await Promise.all([
    sb.from('leagues').select('id, name, sort_order').order('sort_order', { ascending: true }),
    sb.from('league_currency_data').select('league_id, currency_id, block_reward, block_time_seconds'),
  ])
  if (l.error) throw new Error(l.error.message)
  if (d.error) throw new Error(d.error.message)
  const leagues = (l.data ?? []) as LeagueInfo[]
  const nameOf = new Map(leagues.map(x => [x.id, x.name]))
  const rewards: Record<string, Record<string, number | null>> = {}, times: Record<string, Record<string, number | null>> = {}
  for (const x of leagues) { rewards[x.name] = {}; times[x.name] = {} }
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
  for (const row of d.data ?? []) {
    const name = nameOf.get(row.league_id)
    if (!name) continue
    rewards[name][row.currency_id] = num(row.block_reward)
    times[name][row.currency_id] = num(row.block_time_seconds)
  }
  return { leagues, rewards, times }
}

/** save block rewards or times: league name → currency → value (null clears it); others keep theirs */
export async function saveBlocks(sb: any, kind: BlockKind, byLeague: Record<string, Record<string, number | null>>, nowIso = new Date().toISOString()) {
  const [{ data: leagues, error }, list] = await Promise.all([sb.from('leagues').select('id, name'), loadCurrencies(sb)])
  if (error) throw new Error(error.message)
  const idOf = new Map((leagues ?? []).map((x: any) => [String(x.name).toUpperCase(), x.id]))
  const known = new Set(list.map(c => c.key))
  const rows = Object.entries(byLeague).flatMap(([league, values]) => {
    const leagueId = idOf.get(league.toUpperCase())
    if (!leagueId) return []
    return Object.entries(values).filter(([k]) => known.has(k)).map(([currency, v]) => ({
      league_id: leagueId, currency_id: currency, [COLUMN[kind]]: v === null || !Number.isFinite(v) ? null : v, updated_at: nowIso,
    }))
  })
  if (!rows.length) return 0
  const { error: e } = await sb.from('league_currency_data').upsert(rows, { onConflict: 'league_id,currency_id' })
  if (e) throw new Error(e.message)
  return rows.length
}

// The Currencies sheet: a row per currency, in the site's order. Same style as the other sheets: lowercase headers named
// like the database columns (currency_id = the table's id), TRUE / FALSE for in_game. Columns are found by their header.
export const CURRENCY_SHEET_COLUMNS = [
  ['currency_id', 'id'], ['name', 'name'], ['symbol', 'symbol'], ['in_game', 'in_game'], ['decimals', 'decimals'],
  ['rc_code', 'rc_code'], ['scale', 'scale'], ['min_withdraw', 'min_withdraw'], ['binance', 'binance'],
  ['coingecko', 'coingecko'], ['usd_price', 'usd_price'], ['aliases', 'aliases'], ['color', 'color'],
] as const

/** league name → RollerCoin's league id (the leagues table's id: the same id gives its stats and its icon) */
let leagueCache: { at: number; ids: Record<string, string> } | null = null
export async function loadLeagueIds(sb: any): Promise<Record<string, string>> {
  if (leagueCache && Date.now() - leagueCache.at < 5 * 60_000) return leagueCache.ids   // kept 5 minutes, like the currencies
  try {
    const { data, error } = await sb.from('leagues').select('id, name, sort_order').order('sort_order', { ascending: true })
    if (!error && data?.length) {
      const ids: Record<string, string> = {}
      for (const l of data) if (l.id) ids[String(l.name).toUpperCase()] = String(l.id)
      leagueCache = { at: Date.now(), ids }
      return ids
    }
  } catch { /* the table can't be read: the built-in ids */ }
  return LEAGUE_IDS
}

// The Leagues sheet: a row per league, in order (league_id = RollerCoin's league id, the table's id)
export const LEAGUE_SHEET_COLUMNS = [
  ['league_id', 'id'], ['name', 'name'], ['min_power_gh', 'min_power_gh'],
] as const
// The merges spreadsheet's tab "parts": a row per part and rarity; tab "forge": the discount per forge level
export const PART_SHEET_COLUMNS = [
  ['part_id', 'part_id'], ['part_type', 'part_type'], ['rarity', 'rarity'], ['required_parts', 'required_parts'], ['merge_fee', 'merge_fee'],
] as const
export const FORGE_SHEET_COLUMNS = [['forge_level', 'level'], ['discount_percent', 'discount_percent']] as const

/** a tab of the spreadsheet by one of these names (any case), made (as the first name) when it has none of them */
export async function ensureTab(sheets: any, spreadsheetId: string, names: string[]): Promise<string> {
  const meta = await sheets.spreadsheets.get({ spreadsheetId })
  const titles: string[] = (meta.data.sheets ?? []).map((x: any) => x.properties?.title ?? '')
  for (const n of names) {
    const t = titles.find(x => x.trim().toLowerCase() === n.toLowerCase())
    if (t) return t
  }
  await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title: names[0] } } }] } })
  return names[0]
}
