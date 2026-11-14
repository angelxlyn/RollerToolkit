import type { VercelRequest, VercelResponse } from '@vercel/node'
import { rcGet, mapLimit } from './_rollercoin.js'

/**
 * GET /api/rc/league?league=DIAMOND%20III
 *
 * Public league statistics from RollerCoin's Network Power page
 * (rollercoin.com/network-power, works while logged out):
 *
 *   /api/league/network-info-by-day?from&to&currency&groupBy&leagueId
 *     groupBy = total_power   → league network power (Gh/s, daily average)
 *               block_reward  → reward per block (small units, daily average)
 *               duration      → block time (seconds, daily average)
 *   /api/wallet/get-currencies-config → small-unit size of each currency
 *
 * For each currency mined in the league it returns network power, reward per
 * block (in whole coins) and block time, from the last complete UTC day.
 * Cached per league so RollerCoin is asked at most every few minutes.
 */

// League ids in league order (RollerCoin's current ids; same as profile league ids)
const LEAGUE_IDS: Record<string, string> = {
  'BRONZE I': '6a846d84d4be9e1aa9a15591', 'BRONZE II': '6a846d84d4be9e1aa9a15592', 'BRONZE III': '6a846d84d4be9e1aa9a15593',
  'SILVER I': '6a846d84d4be9e1aa9a15594', 'SILVER II': '6a846d84d4be9e1aa9a15595', 'SILVER III': '6a846d84d4be9e1aa9a15596',
  'GOLD I': '6a846d84d4be9e1aa9a15597', 'GOLD II': '6a846d84d4be9e1aa9a15598', 'GOLD III': '6a846d84d4be9e1aa9a15599',
  'PLATINUM I': '6a846d84d4be9e1aa9a1559a', 'PLATINUM II': '6a846d84d4be9e1aa9a1559b', 'PLATINUM III': '6a846d84d4be9e1aa9a1559c',
  'DIAMOND I': '6a846d84d4be9e1aa9a1559d', 'DIAMOND II': '6a846d84d4be9e1aa9a1559e', 'DIAMOND III': '6a846d84d4be9e1aa9a1559f',
  'TITAN I': '6a846d84d4be9e1aa9a155a0', 'TITAN II': '6a846d84d4be9e1aa9a155a1', 'TITAN III': '6a846d84d4be9e1aa9a155a2',
  'EMERALD I': '6a846d84d4be9e1aa9a155a3', 'EMERALD II': '6a846d84d4be9e1aa9a155a4', 'EMERALD III': '6a846d84d4be9e1aa9a155a5',
  'LEGEND': '6a846d84d4be9e1aa9a155a6',
}

// RollerCoin currency code → RollerToolkit currency key, with a fallback small-unit size
// (used only if the live currency config can't be read). BTC is stored x100 (1e10).
const CURRENCIES: { code: string; key: string; scale: number }[] = [
  { code: 'RLT', key: 'rlt', scale: 1e6 },
  { code: 'RST', key: 'rst', scale: 1e6 },
  { code: 'HMT', key: 'hmt', scale: 1e6 },
  { code: 'SAT', key: 'btc', scale: 1e10 },
  { code: 'LTC_SMALL', key: 'ltc', scale: 1e8 },
  { code: 'BNB_SMALL', key: 'bnb', scale: 1e10 },
  { code: 'MATIC_SMALL', key: 'pol', scale: 1e10 },
  { code: 'XRP_SMALL', key: 'xrp', scale: 1e6 },
  { code: 'DOGE_SMALL', key: 'doge', scale: 1e4 },
  { code: 'ETH_SMALL', key: 'eth', scale: 1e10 },
  { code: 'TRX_SMALL', key: 'trx', scale: 1e10 },
  { code: 'SOL_SMALL', key: 'sol', scale: 1e9 },
  { code: 'ALGO_SMALL', key: 'algo', scale: 1e6 },
  { code: 'USDT_SMALL', key: 'usdt', scale: 1e6 },
]
const METRICS = ['total_power', 'block_reward', 'duration'] as const
type Metric = typeof METRICS[number]

const CACHE_MS = 10 * 60 * 1000
const cache = new Map<string, { at: number; body: unknown }>()
let scaleCache: { at: number; scales: Record<string, number> } | null = null

const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** small-unit size per currency code from RollerCoin's config (to_small x divider). */
async function currencyScales(): Promise<Record<string, number>> {
  if (scaleCache && Date.now() - scaleCache.at < 6 * 60 * 60 * 1000) return scaleCache.scales
  const scales: Record<string, number> = Object.fromEntries(CURRENCIES.map(c => [c.code, c.scale]))
  try {
    const data = await rcGet('/api/wallet/get-currencies-config')
    const list: any[] = Array.isArray(data) ? data : (data?.currencies_config ?? [])
    for (const c of list) {
      const code = String(c?.balance_key ?? '')
      const toSmall = Number(c?.to_small), divider = Number(c?.divider) || 1
      if (code in scales && toSmall > 0) scales[code] = toSmall * divider
    }
  } catch { /* keep fallbacks */ }
  scaleCache = { at: Date.now(), scales }
  return scales
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const league = String(req.query.league ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
  const leagueId = LEAGUE_IDS[league]
  if (!leagueId) return res.status(400).json({ error: `Unknown league "${req.query.league ?? ''}".` })

  const hit = cache.get(league)
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
    return res.status(200).json({ ...(hit.body as object), cached: true })
  }

  const today = new Date()
  const from = ymd(new Date(today.getTime() - 3 * 86400000))
  const to = ymd(today)
  const yesterday = ymd(new Date(today.getTime() - 86400000))

  try {
    const scales = await currencyScales()
    const jobs = CURRENCIES.flatMap(c => METRICS.map(m => ({ c, m })))
    const results = await mapLimit(jobs, 6, async ({ c, m }) => {
      const q = `from=${from}&to=${to}&currency=${encodeURIComponent(c.code)}&groupBy=${m}&leagueId=${leagueId}`
      try {
        const rows: { date: string; value: number }[] = await rcGet(`/api/league/network-info-by-day?${q}`)
        return { c, m, rows: Array.isArray(rows) ? rows : [] }
      } catch {
        return { c, m, rows: [] as { date: string; value: number }[] }
      }
    })

    // Last complete UTC day (yesterday) when present, else the latest day with data
    const pick = (rows: { date: string; value: number }[]) => {
      const valid = rows.filter(r => Number(r.value) > 0)
      return valid.find(r => r.date === yesterday) ?? valid[valid.length - 1] ?? null
    }
    const byCurrency: Record<string, Partial<Record<Metric, { date: string; value: number }>>> = {}
    for (const { c, m, rows } of results) {
      const p = pick(rows)
      if (p) (byCurrency[c.code] ??= {})[m] = p
    }

    const currencies: Record<string, { networkPowerGh: number; perBlock: number; blockTimeSec: number; date: string; code: string }> = {}
    let date = ''
    for (const c of CURRENCIES) {
      const d = byCurrency[c.code]
      if (!d?.total_power || !d.block_reward || !d.duration) continue // not mined in this league
      currencies[c.key] = {
        networkPowerGh: Number(d.total_power.value),
        perBlock: Number(d.block_reward.value) / (scales[c.code] || c.scale),
        blockTimeSec: Number(d.duration.value),
        date: d.total_power.date,
        code: c.code,
      }
      if (d.total_power.date > date) date = d.total_power.date
    }
    if (Object.keys(currencies).length === 0) {
      return res.status(502).json({ error: 'RollerCoin returned no league data right now. Try again shortly, or paste the stats.' })
    }

    const body = { league, leagueId, date, basis: 'daily-average', fetchedAt: new Date().toISOString(), currencies }
    cache.set(league, { at: Date.now(), body })
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
    return res.status(200).json(body)
  } catch (err: any) {
    console.error('rc/league lookup failed', league, err?.message)
    return res.status(502).json({ error: 'Could not reach RollerCoin right now. Try again shortly, or paste the stats.' })
  }
}
